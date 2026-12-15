import { Link } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { AlertCircle } from "lucide-react";

export default function NotFound() {
  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-background p-4">
      <Card className="w-full max-w-md">
        <CardContent className="pt-6 space-y-4">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-7 w-7 text-rose-500 shrink-0" />
            <h1 className="text-xl font-bold text-foreground">Page Not Found</h1>
          </div>

          <p className="text-sm text-muted-foreground">
            This screen is not available. Tap below to go back to your home screen.
          </p>

          <Link href="/">
            <Button className="w-full rounded-xl">Go to Home</Button>
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
