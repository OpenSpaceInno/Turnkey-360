import { config } from 'dotenv';
import mysql from 'mysql2/promise';

// Load .env file
config();

const DATABASE_URL = process.env.DATABASE_URL;
const MYSQL_URL = process.env.MYSQL_URL;

console.log('\n🔍 Testing Database Connection...\n');

let testedAny = false;

// 1. Test MySQL if configured
if (MYSQL_URL || DATABASE_URL?.startsWith('mysql://')) {
  const urlToTest = MYSQL_URL || DATABASE_URL;
  console.log(`🔌 Testing MySQL Connection: ${urlToTest.replace(/:([^@:]+)@/, ':****@')} ...`);
  try {
    const parsed = new URL(urlToTest);
    const connection = await mysql.createConnection({
      host: parsed.hostname || '127.0.0.1',
      port: parsed.port ? parseInt(parsed.port, 10) : 3306,
      user: decodeURIComponent(parsed.username || 'root'),
      password: decodeURIComponent(parsed.password || ''),
      database: parsed.pathname ? parsed.pathname.replace(/^\//, '') : 'turnkey_360_db',
      connectTimeout: 8000,
    });

    const [verResult] = await connection.query('SELECT VERSION() as version, DATABASE() as db');
    const dbName = verResult[0]?.db || 'turnkey_360_db';
    const version = verResult[0]?.version || 'unknown';

    console.log(`✅ Successfully connected to MySQL database '${dbName}'!`);
    console.log(`📦 MySQL Server Version: ${version}`);

    const [tables] = await connection.query(`
      SELECT TABLE_NAME as tableName 
      FROM information_schema.TABLES 
      WHERE TABLE_SCHEMA = ?
      ORDER BY TABLE_NAME ASC
    `, [dbName]);

    console.log(`📊 Found ${tables.length} tables in MySQL:`);
    for (const t of tables.slice(0, 10)) {
      console.log(`   - ${t.tableName}`);
    }
    if (tables.length > 10) {
      console.log(`   ... and ${tables.length - 10} more tables`);
    }
    console.log('');
    await connection.end();
    testedAny = true;
  } catch (error) {
    console.error(`❌ MySQL Connection failed: ${error.message}\n`);
  }
}

if (!testedAny) {
  console.log('ℹ️  No active MySQL connection could be verified.');
  console.log('   Set MYSQL_URL=mysql://root:password@127.0.0.1:3306/turnkey_360_db in .env for MySQL');
}

console.log('========================================================\n');
