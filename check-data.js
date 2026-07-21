const { Client } = require('pg');




const client = new Client({
     connectionString: "postgresql://postgres.dhztrmngzxlmmarrvllq:Deepika%40191117@aws-1-ap-south-1.pooler.supabase.com:5432/postgres"
  
});

async function checkTable() {
  try {
    await client.connect();
    const res = await client.query(`
      SELECT EXISTS (
        SELECT FROM information_schema.tables 
        WHERE table_schema = 'public' 
        AND table_name = 'test_cases'
      );
    `);
    console.log("Does 'testcases' table exist?", res.rows[0].exists);
  } catch (err) {
    console.error("Error checking table:", err);
  } finally {
    await client.end();
  }
}

checkTable();


