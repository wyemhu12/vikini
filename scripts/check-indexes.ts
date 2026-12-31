// Script để kiểm tra các indexes trên Supabase
// Usage: ts-node scripts/check-indexes.ts hoặc npx tsx scripts/check-indexes.ts
/* eslint-disable no-console */

import { createClient } from "@supabase/supabase-js";
import * as fs from "fs";
import * as path from "path";

// Load environment variables
function loadEnvFile(): void {
  const envFiles = [".env.local", "env.local", ".env"];

  for (const envFile of envFiles) {
    const envPath = path.join(process.cwd(), envFile);
    if (fs.existsSync(envPath)) {
      const content = fs.readFileSync(envPath, "utf-8");
      const lines = content.split("\n");

      for (const line of lines) {
        const trimmedLine = line.trim();
        if (!trimmedLine || trimmedLine.startsWith("#")) continue;

        const equalIndex = trimmedLine.indexOf("=");
        if (equalIndex === -1) continue;

        const key = trimmedLine.substring(0, equalIndex).trim();
        let value = trimmedLine.substring(equalIndex + 1).trim();

        if (
          (value.startsWith('"') && value.endsWith('"')) ||
          (value.startsWith("'") && value.endsWith("'"))
        ) {
          value = value.slice(1, -1);
        }

        if (!process.env[key]) {
          process.env[key] = value;
        }
      }

      console.log(`📄 Loaded environment variables from ${envFile}\n`);
      break;
    }
  }
}

loadEnvFile();

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
const supabaseServiceKey =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.SUPABASE_SERVICE_KEY ||
  process.env.SUPABASE_SERVICE_ROLE ||
  process.env.SUPABASE_SERVICE;

if (!supabaseUrl || !supabaseServiceKey) {
  console.error("❌ Missing Supabase credentials!");
  process.exit(1);
}

const _supabase = createClient(supabaseUrl, supabaseServiceKey, {
  auth: { persistSession: false },
});

interface ExpectedIndex {
  name: string;
  columns: string[];
  desc?: boolean;
  partial?: string;
}

interface ExpectedIndexes {
  [tableName: string]: ExpectedIndex[];
}

// Expected indexes aligned with current supabase/migrations/*.sql (incl. D3 hardening)
const expectedIndexes: ExpectedIndexes = {
  conversations: [
    { name: "idx_conversations_user_updated", columns: ["user_id", "updated_at"], desc: true },
  ],
  messages: [
    { name: "idx_messages_conversation_created_at", columns: ["conversation_id", "created_at"] },
    {
      name: "idx_messages_conv_client_msg_id_unique",
      columns: ["conversation_id", "meta->>clientMessageId"],
      partial: "meta->>'clientMessageId' IS NOT NULL",
    },
    { name: "idx_messages_gallery_created_at", columns: ["created_at", "id"], desc: true },
    { name: "idx_messages_storage_refs_attachment", columns: ["conversation_id"] },
    { name: "idx_messages_storage_refs_generated", columns: ["conversation_id"] },
  ],
  files: [
    { name: "idx_files_conversation", columns: ["conversation_id"] },
    { name: "idx_files_user", columns: ["user_id"] },
    {
      name: "idx_files_expires_at",
      columns: ["expires_at"],
      partial: "expires_at IS NOT NULL",
    },
    {
      name: "idx_files_message_id",
      columns: ["message_id"],
      partial: "message_id IS NOT NULL",
    },
  ],
  knowledge_chunks: [
    {
      name: "idx_knowledge_chunks_embedding_halfvec_hnsw",
      columns: ["(embedding::halfvec(3072)) halfvec_cosine_ops"],
    },
  ],
  admin_audit_logs: [
    { name: "idx_audit_logs_created_at", columns: ["created_at"], desc: true },
    { name: "idx_audit_logs_action", columns: ["action"] },
    { name: "idx_audit_logs_admin_email_trgm", columns: ["admin_email gin_trgm_ops"] },
    { name: "idx_audit_logs_target_email_trgm", columns: ["target_email gin_trgm_ops"] },
    { name: "idx_audit_logs_target_id_trgm", columns: ["target_id gin_trgm_ops"] },
  ],
  daily_ai_telemetry_rollups: [
    { name: "idx_daily_ai_telemetry_rollups_date", columns: ["date"], desc: true },
  ],
};

async function checkIndexes(): Promise<void> {
  console.log("🔍 Checking database indexes...\n");
  console.log(
    `📡 Connected to: ${(supabaseUrl ?? "").replace(/https?:\/\//, "").split("/")[0] || "(unknown)"}\n`
  );

  console.log("⚠️  Note: Supabase JS client doesn't support direct SQL queries.");
  console.log("💡 To check indexes, run this SQL in Supabase SQL Editor:\n");
  console.log("─".repeat(60));

  const sqlQuery = `
-- Check existing indexes
SELECT 
  tablename,
  indexname,
  indexdef
FROM pg_indexes
WHERE schemaname = 'public'
  AND tablename IN ('conversations', 'messages', 'files', 'knowledge_chunks', 'admin_audit_logs', 'daily_ai_telemetry_rollups')
ORDER BY tablename, indexname;
  `;

  console.log(sqlQuery);
  console.log("─".repeat(60));

  console.log("\n📋 Expected indexes by table:\n");

  for (const [tableName, indexes] of Object.entries(expectedIndexes)) {
    console.log(`\n📊 ${tableName}:`);
    indexes.forEach((idx) => {
      const cols = idx.columns.join(", ") + (idx.desc ? " DESC" : "");
      const partial = idx.partial ? ` WHERE ${idx.partial}` : "";
      console.log(`   ✓ ${idx.name} ON (${cols})${partial}`);
    });
  }

  console.log("\n💡 To create missing indexes, see: database-optimizations.sql");
}

checkIndexes().catch(console.error);
