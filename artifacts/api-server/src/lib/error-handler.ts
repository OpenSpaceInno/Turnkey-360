import type { Response } from "express";
import { logger } from "./logger";

export interface MappedHttpError {
  statusCode: number;
  message: string;
}

const TECHNICAL_LEAK_RE =
  /\b(SELECT|INSERT\s+INTO|UPDATE\s+\S+\s+SET|DELETE\s+FROM|CREATE\s+TABLE|ALTER\s+TABLE|ER_[A-Z0-9_]+|ECONNREFUSED|ETIMEDOUT|PROTOCOL_CONNECTION_LOST|DrizzleQueryError|Cannot read propert|is not a function|is not defined|SQL syntax)\b/i;

function extractDbCode(err: any): { code: string; errno: number | undefined } {
  const code = String(err?.code || err?.cause?.code || "").toUpperCase();
  const rawErrno = err?.errno ?? err?.cause?.errno;
  const errno = typeof rawErrno === "number" ? rawErrno : undefined;
  return { code, errno };
}

/**
 * Translate raw database, JSON parser, validation, and runtime exceptions into
 * safe HTTP status codes and user-friendly messages without leaking SQL or stack internals.
 */
export function mapErrorToHttpResponse(
  err: any,
  fallbackMessage = "Something went wrong while processing your request. Please try again.",
): MappedHttpError {
  if (!err) {
    return { statusCode: 500, message: fallbackMessage };
  }

  // Body-parser / malformed JSON or payload-too-large
  if (err?.type === "entity.too.large" || err?.status === 413) {
    return {
      statusCode: 413,
      message: "The uploaded file or request is too large. Please use a smaller file and try again.",
    };
  }
  if (err?.type === "entity.parse.failed" || (err instanceof SyntaxError && (err as { status?: number })?.status === 400)) {
    return {
      statusCode: 400,
      message: "The submitted data could not be read properly. Please refresh the page and try again.",
    };
  }

  // Zod validation errors
  if (err?.name === "ZodError" && Array.isArray(err?.issues) && err.issues.length > 0) {
    const details = err.issues
      .slice(0, 3)
      .map((i: any) => {
        const field = Array.isArray(i.path) && i.path.length > 0 ? `${i.path.join(".")}: ` : "";
        return `${field}${i.message}`;
      })
      .join("; ");
    return {
      statusCode: 400,
      message: details || "Please check the highlighted form fields and try again.",
    };
  }

  // MySQL / Drizzle wrapped database errors
  const { code, errno } = extractDbCode(err);
  if (code === "ER_DUP_ENTRY" || errno === 1062) {
    return {
      statusCode: 409,
      message: "A record with this code, number, or email already exists. Please use a unique value.",
    };
  }
  if (
    code === "ER_NO_REFERENCED_ROW_2" ||
    code === "ER_NO_REFERENCED_ROW" ||
    errno === 1452 ||
    errno === 1216
  ) {
    return {
      statusCode: 400,
      message: "The linked project, vendor, or user record could not be found. Please refresh and try again.",
    };
  }
  if (
    code === "ER_ROW_IS_REFERENCED_2" ||
    code === "ER_ROW_IS_REFERENCED" ||
    errno === 1451 ||
    errno === 1217
  ) {
    return {
      statusCode: 409,
      message: "This record is linked to active project transactions and cannot be deleted.",
    };
  }
  if (code === "ER_DATA_TOO_LONG" || errno === 1406) {
    return {
      statusCode: 400,
      message: "One of the entered fields is too long. Please shorten the text and try again.",
    };
  }
  if (code === "ER_BAD_NULL_ERROR" || errno === 1048) {
    return {
      statusCode: 400,
      message: "Some required information is missing. Please fill in all required fields.",
    };
  }
  if (
    code === "ER_TRUNCATED_WRONG_VALUE" ||
    code === "ER_TRUNCATED_WRONG_VALUE_FOR_FIELD" ||
    errno === 1292 ||
    errno === 1366
  ) {
    return {
      statusCode: 400,
      message: "Please verify that all dates, numbers, and amounts are formatted correctly.",
    };
  }
  if (
    code === "ECONNREFUSED" ||
    code === "PROTOCOL_CONNECTION_LOST" ||
    code === "ETIMEDOUT" ||
    code === "ENOTFOUND" ||
    code === "ER_CON_COUNT_ERROR" ||
    code === "ER_LOCK_WAIT_TIMEOUT"
  ) {
    return {
      statusCode: 503,
      message: "The database service is temporarily unavailable or busy. Please try again in a moment.",
    };
  }

  const explicitStatus = Number(err?.status || err?.statusCode || 0);
  const rawMessage = typeof err?.message === "string" ? err.message.trim() : "";

  if (explicitStatus >= 400 && explicitStatus < 500) {
    const safeMsg =
      rawMessage && !TECHNICAL_LEAK_RE.test(rawMessage)
        ? rawMessage
        : "Your request could not be completed. Please check the entered details.";
    return { statusCode: explicitStatus, message: safeMsg };
  }

  // Never leak SQL/internal stack strings on 500 errors
  if (explicitStatus === 503 && rawMessage && !TECHNICAL_LEAK_RE.test(rawMessage)) {
    return { statusCode: 503, message: rawMessage };
  }

  return { statusCode: 500, message: fallbackMessage };
}

/**
 * Log full diagnostic error internally and send a clean user-friendly JSON error response.
 */
export function sendRouteError(
  res: Response,
  err: unknown,
  context: string,
  fallbackMessage?: string,
): void {
  const mapped = mapErrorToHttpResponse(err, fallbackMessage);
  logger.error({ err, context, statusCode: mapped.statusCode }, `Route error in ${context}`);
  if (!res.headersSent) {
    res.status(mapped.statusCode).json({
      error: mapped.message,
      statusCode: mapped.statusCode,
    });
  }
}
