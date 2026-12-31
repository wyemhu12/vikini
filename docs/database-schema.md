# Database Schema - Vikini

> **Updated**: 2026-12-31  
> **Database**: Supabase PostgreSQL (26 active `public` tables, 10 `SECURITY DEFINER` RPCs)

---

## 1. Entity Relationship Diagram (ERD)

```mermaid
erDiagram
    profiles ||--o{ conversations : "owns"
    profiles ||--o{ gems : "creates"
    profiles ||--o{ personas : "creates"
    profiles ||--o{ daily_message_counts : "tracks"
    profiles ||--o{ projects : "owns"
    profiles ||--o{ admin_audit_logs : "logs"
    profiles }o--|| rank_configs : "has rank"
    profiles }o--o| temp_user_ranks : "mapped from"

    conversations ||--o{ messages : "contains"
    conversations ||--o{ files : "has"
    conversations }o--o| gems : "uses"
    conversations }o--o| personas : "uses"
    conversations }o--o| projects : "belongs to"

    gems ||--o{ gem_versions : "has versions"
    gems ||--o{ gem_runs : "tracks usage"



    profiles {
        text id PK
        text email UK
        text rank
        boolean is_blocked
        text default_model
        timestamptz created_at
        timestamptz updated_at
    }

    rank_configs {
        text rank PK
        integer daily_message_limit
        integer max_file_size_mb
        integer daily_dictation_minutes
        integer daily_live_1_minutes
        integer daily_live_duplex_minutes
        jsonb features
        jsonb allowed_models
        timestamptz updated_at
    }

    daily_live_usage {
        text user_id PK
        date date PK
        integer dictation_seconds
        integer live_1_seconds
        integer live_duplex_seconds
        timestamptz updated_at
    }

    user_byok_keys {
        text user_id PK
        text provider PK
        text encrypted_api_key
        text key_hint
        timestamptz created_at
        timestamptz updated_at
    }

    user_prompt_studio_settings {
        text user_id PK
        text settings_encrypted
        integer version
        timestamptz created_at
        timestamptz updated_at
    }

    novelcrafter_trash_items {
        uuid id PK
        uuid conversation_id FK
        text user_id
        text item_type
        text original_item_id
        text item_subtype
        text title_encrypted
        text preview_encrypted
        text payload_encrypted
        integer word_count
        timestamptz deleted_at
        timestamptz expires_at
    }

    conversations {
        uuid id PK
        text user_id FK
        text title
        text model
        text last_message_preview
        uuid gem_id FK
        uuid persona_id FK
        uuid project_id FK
        uuid parent_conversation_id FK
        uuid forked_from_message_id FK
        timestamptz created_at
        timestamptz updated_at
    }

    messages {
        uuid id PK
        uuid conversation_id FK
        text role
        text content
        jsonb meta
        timestamptz created_at
    }

    gems {
        uuid id PK
        text slug UK
        text name
        text description
        text icon
        text color
        text user_id FK
        boolean is_premade
        timestamptz deleted_at
        timestamptz created_at
        timestamptz updated_at
    }

    gem_versions {
        uuid id PK
        uuid gem_id FK
        integer version
        text instructions
        text created_by
        timestamptz created_at
    }

    gem_runs {
        uuid id PK
        uuid gem_id FK
        text user_id FK
        timestamptz created_at
    }

    files {
        uuid id PK
        uuid conversation_id FK
        text user_id
        text filename
        text storage_path
        text mime_type
        text kind
        integer size_bytes
        text extracted_text
        integer token_count
        text gemini_file_name
        text gemini_file_uri
        timestamptz gemini_expires_at
        boolean gemini_ready
        timestamptz expires_at
        timestamptz created_at
    }

    daily_message_counts {
        text user_id PK
        date date PK
        integer count
    }

    daily_ai_telemetry_rollups {
        date date PK
        text feature PK
        text model PK
        text provider
        bigint request_count
        bigint error_count
        bigint input_tokens
        bigint output_tokens
        bigint cached_input_tokens
        numeric estimated_cost_usd
        bigint total_duration_ms
        bigint total_ttft_ms
        bigint ttft_sample_count
        timestamptz updated_at
    }

    temp_user_ranks {
        text email PK
        text rank
    }

    projects ||--o{ knowledge_documents : "has docs"
    projects ||--o{ conversations : "groups"
    knowledge_documents ||--o{ knowledge_chunks : "has chunks"

    projects {
        uuid id PK
        text user_id FK
        text name
        text description
        text icon
        text color
        text embedding_model
        timestamptz created_at
        timestamptz updated_at
    }

    knowledge_documents {
        uuid id PK
        uuid project_id FK
        text user_id FK
        text filename
        text mime_type
        integer size_bytes
        integer total_chunks
        text embedding_model
        text status
        text error_message
        timestamptz created_at
        timestamptz updated_at
    }

    knowledge_chunks {
        uuid id PK
        uuid document_id FK
        uuid project_id FK
        text user_id FK
        integer chunk_index
        text content
        jsonb metadata
        vector embedding
        timestamptz created_at
    }
```

---

## 2. Chi Tiết Các Bảng

### 2.1 `profiles` - Hồ sơ người dùng

| Cột             | Kiểu          | Ràng buộc       | Mô tả                                                                            |
| --------------- | ------------- | --------------- | -------------------------------------------------------------------------------- |
| `id`            | `TEXT`        | PRIMARY KEY     | Email người dùng (canonical userId, lowercase)                                   |
| `email`         | `TEXT`        | UNIQUE NOT NULL | Email đăng nhập                                                                  |
| `rank`          | `TEXT`        | NOT NULL, CHECK | Xếp hạng: `basic`, `pro`, `admin`, `not_whitelisted`                             |
| `is_blocked`    | `BOOLEAN`     | DEFAULT false   | Trạng thái khóa tài khoản                                                        |
| `default_model` | `TEXT`        | NULLABLE        | Model chat mặc định cá nhân (NULL = dùng `DEFAULT_MODEL`: `openai/gpt-oss-120b`) |
| `created_at`    | `TIMESTAMPTZ` | DEFAULT now()   | Thời gian tạo                                                                    |
| `updated_at`    | `TIMESTAMPTZ` | DEFAULT now()   | Thời gian cập nhật (auto trigger)                                                |

**Index**: `idx_profiles_email`, `idx_profiles_rank`, `idx_profiles_is_blocked`

---

### 2.2 `rank_configs` - Cấu hình xếp hạng

| Cột                         | Kiểu          | Ràng buộc                                                  | Mô tả                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| --------------------------- | ------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `rank`                      | `TEXT`        | PRIMARY KEY                                                | Tên rank: `basic`, `pro`, `admin`                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `daily_message_limit`       | `INTEGER`     | NOT NULL                                                   | Giới hạn tin nhắn/ngày                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `max_file_size_mb`          | `INTEGER`     | NOT NULL                                                   | Giới hạn file upload (MB)                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `daily_dictation_minutes`   | `INTEGER`     | NOT NULL DEFAULT 0                                         | Hạn mức Smart Dictation (`gemini-transcribe-live-1`) mỗi ngày UTC (`10` mặc định cho `basic`, `-1` = không giới hạn, migration `20261217180000`)                                                                                                                                                                                                                                                                                                                                                  |
| `daily_live_1_minutes`      | `INTEGER`     | NOT NULL DEFAULT 0                                         | Hạn mức Vikini Live 1 (`gemini-live-1`) mỗi ngày UTC (`5` mặc định cho `basic`, `-1` = không giới hạn, migration `20261217180000`)                                                                                                                                                                                                                                                                                                                                                                |
| `daily_live_duplex_minutes` | `INTEGER`     | NOT NULL DEFAULT 0                                         | Hạn mức Vikini Live Duplex 1 (`gemini-live-duplex-1`) mỗi ngày UTC (`0` = khóa với Basic non-BYOK, `-1` = không giới hạn, migration `20261217180000`)                                                                                                                                                                                                                                                                                                                                             |
| `image_batch_limits`        | `JSONB`       | NOT NULL DEFAULT `'{"maxBatchSize": 1, "quotas": {}}'`     | Hạn mức tạo nhiều ảnh cùng lúc trong Image Studio (`maxBatchSize`: 1–4, `quotas`: map `"2".."4"` -> 0..9999/ngày, CHECK `rank_configs_image_batch_limits_check`, migration `20261219220000`)                                                                                                                                                                                                                                                                                                      |
| `features`                  | `JSONB`       | DEFAULT '{}'                                               | Feature flags: `web_search`, `unlimited_gems`, `live_voice`, `live_video`                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `allowed_models`            | `JSONB`       | DEFAULT '["openai/gpt-oss-120b", "gemini-3.5-flash-lite"]' | Danh sách model AI được phép theo rank (migration `20261208000000_openuncensored_and_default_model.sql` bổ sung `openai/gpt-oss-120b` cho `basic`/`pro`/`admin`, thêm 4 model OpenUncensored cho `pro`/`admin`, loại bỏ 3 DeepSeek OpenRouter ID cũ; migration `20261224000000_add_mimo_v26_flash_uncensored_thinking.sql` thêm `mimo-v2.6-flash-uncensored-thinking` cho `pro`/`admin`; migration `20261224120000_add_venice_uncensored_1_2.sql` thêm `venice-uncensored-1-2` cho `pro`/`admin`) |
| `updated_at`                | `TIMESTAMPTZ` | DEFAULT now()                                              | Thời gian cập nhật                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

**Dữ liệu mặc định (Tier B)**:
| Rank | Messages/Day | Max File | Dictation | Live 1 | Live Duplex | Features |
| ----- | ------------ | -------- | --------- | ------ | ----------- | ---------------------------------------------------------------------------- |
| basic | 20 | 5MB | 10m/day | 5m/day | 0m (BYOK) | `web_search: false, live_voice: true, live_video: false` |
| pro | 100 | 50MB | 45m/day | 25m/day| 5m/day | `web_search: true, live_voice: true, live_video: true` |
| admin | 9999 | 100MB | `-1` | `-1` | `-1` | `web_search: true, unlimited_gems: true, live_voice: true, live_video: true` |

---

### 2.3 `conversations` - Cuộc hội thoại

| Cột                      | Kiểu          | Ràng buộc                       | Mô tả                                   |
| ------------------------ | ------------- | ------------------------------- | --------------------------------------- |
| `id`                     | `UUID`        | PRIMARY KEY                     | ID cuộc hội thoại                       |
| `user_id`                | `TEXT`        | NOT NULL                        | Email người dùng (lowercase)            |
| `title`                  | `TEXT`        | DEFAULT 'New Chat'              | Tiêu đề (auto-generated)                |
| `model`                  | `TEXT`        |                                 | Model AI đang sử dụng                   |
| `last_message_preview`   | `TEXT`        |                                 | Đoạn xem trước tin nhắn gần nhất        |
| `gem_id`                 | `UUID`        | FK → gems(id) nullable          | GEM được áp dụng                        |
| `persona_id`             | `UUID`        | FK → personas(id) nullable      | Persona cá nhân hóa được áp dụng        |
| `project_id`             | `UUID`        | FK → projects(id) nullable      | Dự án chứa cuộc hội thoại               |
| `parent_conversation_id` | `UUID`        | FK → conversations(id) nullable | Cuộc hội thoại gốc nếu là nhánh tách ra |
| `forked_from_message_id` | `UUID`        | FK → messages(id) nullable      | Tin nhắn mốc được chọn để rẽ nhánh      |
| `created_at`             | `TIMESTAMPTZ` | DEFAULT now()                   | Thời gian tạo                           |
| `updated_at`             | `TIMESTAMPTZ` | DEFAULT now()                   | Thời gian cập nhật                      |

**Index**: `idx_conversations_user_id`, `idx_conversations_updated_at`, `idx_conversations_user_updated`, `idx_conversations_persona_id`, `idx_conversations_parent_id`, `idx_conversations_forked_from_msg`

---

### 2.4 `messages` - Tin nhắn

| Cột               | Kiểu          | Ràng buộc              | Mô tả                                  |
| ----------------- | ------------- | ---------------------- | -------------------------------------- |
| `id`              | `UUID`        | PRIMARY KEY            | ID tin nhắn                            |
| `conversation_id` | `UUID`        | FK → conversations(id) | Cuộc hội thoại chứa tin nhắn           |
| `role`            | `TEXT`        | NOT NULL               | `user`, `assistant`, hoặc `system`     |
| `content`         | `TEXT`        |                        | Nội dung (**đã mã hóa AES**)           |
| `meta`            | `JSONB`       |                        | Dữ liệu bổ sung (sources, attachments) |
| `created_at`      | `TIMESTAMPTZ` | DEFAULT now()          | Thời gian tạo                          |

> [!IMPORTANT]
> **Mã hóa**: Cột `content` được mã hóa bằng `encryptText()` trước khi lưu và giải mã bằng `decryptText()` khi đọc. Xem `/lib/core/encryption.ts`.
> **Novelcrafter Studio (`meta.novelcrafterType`)**: Các cuộc hội thoại Novelcrafter (`conversations.model = 'vikini-novelcrafter'`) lưu trạng thái bản thảo mã hóa AES-256-GCM trong bảng `messages` (`role = 'system'`) với `meta.novelcrafterType = 'story_state'` (`isContextOnly: true`, `version`, `updatedAt`, `contentChars`). Khi người dùng xác nhận khôi phục một bản ghi bị lỗi giải mã, bản gốc trước khi ghi đè được lưu trữ an toàn vào một dòng riêng có `meta.novelcrafterType = 'story_state_corrupted_backup'` (`sourceRowId`, `corruptedVersion`, `corruptedAt`).

**Index**: `idx_messages_conversation_id`, `idx_messages_created_at`, `idx_messages_conversation_created_at`, `idx_messages_gallery_created_at` (partial), `idx_messages_gallery_conv_created` (partial), `idx_messages_conv_client_msg_id_unique` (partial unique)

---

### 2.5 `gems` - AI Personas (Metadata)

| Cột           | Kiểu          | Ràng buộc     | Mô tả                             |
| ------------- | ------------- | ------------- | --------------------------------- |
| `id`          | `UUID`        | PRIMARY KEY   | ID của GEM                        |
| `slug`        | `TEXT`        | UNIQUE        | URL-friendly identifier           |
| `name`        | `TEXT`        | NOT NULL      | Tên hiển thị                      |
| `description` | `TEXT`        |               | Mô tả ngắn                        |
| `icon`        | `TEXT`        |               | Emoji hoặc icon name              |
| `color`       | `TEXT`        |               | Mã màu hex                        |
| `user_id`     | `TEXT`        |               | Email chủ sở hữu (NULL = premade) |
| `is_premade`  | `BOOLEAN`     | DEFAULT false | GEM hệ thống (read-only)          |
| `deleted_at`  | `TIMESTAMPTZ` |               | Dấu thời gian xóa mềm (nullable)  |
| `created_at`  | `TIMESTAMPTZ` | DEFAULT now() | Thời gian tạo                     |
| `updated_at`  | `TIMESTAMPTZ` | DEFAULT now() | Thời gian cập nhật                |

> [!NOTE]
> Bảng `gems` chỉ lưu metadata (khớp `src/types/database.types.ts`). Nội dung system prompt (`instructions`) và số phiên bản (`version`) được lưu trong bảng `gem_versions`. Migration `20261217180500_seed_voice_premade_gems.sql` seed thêm **5 Premade Voice GEMs** (`voice-podcast-mentor`, `voice-speaking-coach`, `voice-rubber-duck`, `voice-screen-copilot`, `voice-novel-brainstormer`) kèm `gem_versions` v1.

---

### 2.6 `gem_versions` - Lịch sử phiên bản GEM

| Cột            | Kiểu          | Ràng buộc     | Mô tả                       |
| -------------- | ------------- | ------------- | --------------------------- |
| `id`           | `UUID`        | PRIMARY KEY   | ID phiên bản                |
| `gem_id`       | `UUID`        | FK → gems(id) | GEM gốc                     |
| `version`      | `INTEGER`     | NOT NULL      | Số phiên bản                |
| `instructions` | `TEXT`        | NOT NULL      | System prompt của phiên bản |
| `created_by`   | `TEXT`        |               | Email người tạo phiên bản   |
| `created_at`   | `TIMESTAMPTZ` | DEFAULT now() | Thời gian tạo               |

**Unique**: `(gem_id, version)`

---

### 2.7 `files` - Tệp đính kèm

| Cột                 | Kiểu          | Ràng buộc              | Mô tả                                                                        |
| ------------------- | ------------- | ---------------------- | ---------------------------------------------------------------------------- |
| `id`                | `UUID`        | PRIMARY KEY            | ID file                                                                      |
| `conversation_id`   | `UUID`        | FK → conversations(id) | Cuộc hội thoại chứa file                                                     |
| `user_id`           | `TEXT`        | NOT NULL               | Email người upload                                                           |
| `filename`          | `TEXT`        | NOT NULL               | Tên file gốc                                                                 |
| `storage_path`      | `TEXT`        | NOT NULL               | Path trong Supabase Storage                                                  |
| `mime_type`         | `TEXT`        |                        | Loại file (image/png, etc.)                                                  |
| `kind`              | `TEXT`        |                        | Phân loại: `image`, `video`, `audio`, `document`, `text`, `archive`, `other` |
| `size_bytes`        | `INTEGER`     |                        | Kích thước file                                                              |
| `extracted_text`    | `TEXT`        |                        | Nội dung trích xuất (cho PDF/text)                                           |
| `token_count`       | `INTEGER`     |                        | Số token ước tính                                                            |
| `gemini_file_name`  | `TEXT`        |                        | Tên file trên Gemini File API                                                |
| `gemini_file_uri`   | `TEXT`        |                        | URI file trên Gemini File API                                                |
| `gemini_expires_at` | `TIMESTAMPTZ` |                        | Thời gian hết hạn Gemini file (48h)                                          |
| `gemini_ready`      | `BOOLEAN`     | DEFAULT false          | File đã sẵn sàng trên Gemini                                                 |
| `expires_at`        | `TIMESTAMPTZ` |                        | Thời gian hết hạn (TTL 30 ngày)                                              |
| `created_at`        | `TIMESTAMPTZ` | DEFAULT now()          | Thời gian tạo                                                                |

**Storage Path Format**: `{userId}/{conversationId}/{uuid}-{filename}`

---

### 2.8 `daily_message_counts` - Đếm tin nhắn hàng ngày

| Cột       | Kiểu      | Ràng buộc                                             | Mô tả                                  |
| --------- | --------- | ----------------------------------------------------- | -------------------------------------- |
| `user_id` | `TEXT`    | PK (composite)                                        | Email người dùng (chuẩn hóa lowercase) |
| `date`    | `DATE`    | PK (composite)                                        | Ngày UTC (YYYY-MM-DD)                  |
| `count`   | `INTEGER` | DEFAULT 0, `CHECK (count IS NOT NULL AND count >= 0)` | Số tin nhắn đã gửi (`20261228150000`)  |

---

### 2.9 `attachments` & `allowed_mime_types` (DELETED)

> [!CAUTION]
> **Đã xóa**: Cả hai bảng `attachments` và `allowed_mime_types` đã được drop trong **migration 021** (unified file system refactor).
>
> - Bảng `attachments` được thay thế bởi `files` (section 2.7).
> - Validation file được thực hiện trong `lib/features/files/fileValidation.ts` thông qua blacklist approach (`BLOCKED_EXTENSIONS`, `BLOCKED_MIME_TYPES`).

---

### 2.10 `projects` - Dự án

| Cột               | Kiểu          | Ràng buộc                                    | Mô tả                      |
| ----------------- | ------------- | -------------------------------------------- | -------------------------- |
| `id`              | `UUID`        | PRIMARY KEY                                  | ID dự án                   |
| `user_id`         | `TEXT`        | NOT NULL                                     | Email người dùng           |
| `name`            | `TEXT`        | NOT NULL                                     | Tên dự án                  |
| `description`     | `TEXT`        |                                              | Mô tả                      |
| `icon`            | `TEXT`        | DEFAULT '📁'                                 | Emoji icon                 |
| `color`           | `TEXT`        | DEFAULT '#6366f1'                            | Mã màu hex                 |
| `embedding_model` | `TEXT`        | NOT NULL DEFAULT 'gemini-embedding-2', CHECK | Model embedding (bất biến) |
| `created_at`      | `TIMESTAMPTZ` | DEFAULT now()                                | Thời gian tạo              |
| `updated_at`      | `TIMESTAMPTZ` | DEFAULT now()                                | Thời gian cập nhật         |

**Unique**: `(user_id, name)`  
**Index**: `projects_user_id_idx`  
**Check Constraint**: `chk_projects_embedding_model: CHECK (embedding_model = 'gemini-embedding-2')`

---

### 2.11 `knowledge_documents` - Tài liệu Knowledge Base

| Cột               | Kiểu          | Ràng buộc                                    | Mô tả                             |
| ----------------- | ------------- | -------------------------------------------- | --------------------------------- |
| `id`              | `UUID`        | PRIMARY KEY                                  | ID tài liệu                       |
| `project_id`      | `UUID`        | FK → projects(id) CASCADE                    | Dự án chứa tài liệu               |
| `user_id`         | `TEXT`        | NOT NULL                                     | Email người upload                |
| `filename`        | `TEXT`        | NOT NULL                                     | Tên file gốc                      |
| `mime_type`       | `TEXT`        |                                              | Loại file                         |
| `size_bytes`      | `INTEGER`     | DEFAULT 0                                    | Kích thước file                   |
| `total_chunks`    | `INTEGER`     | DEFAULT 0                                    | Số chunks sau khi chia            |
| `embedding_model` | `TEXT`        | NOT NULL DEFAULT 'gemini-embedding-2', CHECK | Model dùng để embed               |
| `status`          | `TEXT`        | DEFAULT 'processing'                         | `processing`, `ready`, `error`    |
| `error_message`   | `TEXT`        |                                              | Chi tiết lỗi (nếu status = error) |
| `created_at`      | `TIMESTAMPTZ` | DEFAULT now()                                | Thời gian tạo                     |
| `updated_at`      | `TIMESTAMPTZ` | DEFAULT now()                                | Thời gian cập nhật                |

**Index**: `knowledge_documents_project_id_idx`, `knowledge_documents_user_id_idx`  
**Check Constraint**: `chk_knowledge_documents_embedding_model: CHECK (embedding_model = 'gemini-embedding-2')`

---

### 2.12 `knowledge_chunks` - Chunks với embeddings

| Cột           | Kiểu           | Ràng buộc                            | Mô tả                         |
| ------------- | -------------- | ------------------------------------ | ----------------------------- |
| `id`          | `UUID`         | PRIMARY KEY                          | ID chunk                      |
| `document_id` | `UUID`         | FK → knowledge_documents(id) CASCADE | Tài liệu gốc                  |
| `project_id`  | `UUID`         | NOT NULL                             | ID dự án (denormalized)       |
| `user_id`     | `TEXT`         | NOT NULL                             | Email owner                   |
| `chunk_index` | `INTEGER`      | NOT NULL                             | Vị trí chunk trong tài liệu   |
| `content`     | `TEXT`         | NOT NULL                             | Nội dung text chunk           |
| `metadata`    | `JSONB`        | DEFAULT '{}'                         | Metadata bổ sung              |
| `embedding`   | `VECTOR(3072)` |                                      | Vector embedding (3072 chiều) |
| `created_at`  | `TIMESTAMPTZ`  | DEFAULT now()                        | Thời gian tạo                 |

**Index**: `knowledge_chunks_project_id_idx`, `knowledge_chunks_document_id_idx`

> [!NOTE]
> Cột `embedding` được cố định số chiều `VECTOR(3072)` tối ưu cho model chuẩn duy nhất `gemini-embedding-2` (API endpoint: `gemini-embedding-2`). Dùng exact cosine similarity search qua RPC `match_project_knowledge`.

---

### 2.13 `personas` - Cấu hình phong cách cá nhân hóa

| Cột                   | Kiểu           | Ràng buộc         | Mô tả                                |
| --------------------- | -------------- | ----------------- | ------------------------------------ |
| `id`                  | `UUID`         | PRIMARY KEY       | ID của Persona                       |
| `user_id`             | `TEXT`         | NOT NULL          | Email người sở hữu                   |
| `name`                | `VARCHAR(100)` | NOT NULL          | Tên hiển thị                         |
| `description`         | `TEXT`         | DEFAULT ''        | Mô tả ngắn                           |
| `tone`                | `VARCHAR(50)`  | DEFAULT 'default' | Giọng điệu phản hồi                  |
| `use_emojis`          | `BOOLEAN`      | DEFAULT true      | Có sử dụng emoji hay không           |
| `use_headers_lists`   | `BOOLEAN`      | DEFAULT true      | Có ưu tiên tiêu đề & danh sách không |
| `user_context`        | `TEXT`         | DEFAULT ''        | Ngữ cảnh cá nhân của người dùng      |
| `custom_instructions` | `TEXT`         | DEFAULT ''        | Chỉ dẫn bổ sung                      |
| `icon`                | `VARCHAR(100)` | DEFAULT ''        | Emoji hoặc icon                      |
| `color`               | `VARCHAR(50)`  | DEFAULT ''        | Mã màu hiển thị                      |
| `is_premade`          | `BOOLEAN`      | DEFAULT false     | Persona mẫu của hệ thống             |
| `created_at`          | `TIMESTAMPTZ`  | DEFAULT now()     | Thời gian tạo                        |
| `updated_at`          | `TIMESTAMPTZ`  | DEFAULT now()     | Thời gian cập nhật                   |

**Index**: `idx_personas_user_id`, `idx_personas_is_premade`

---

### 2.14 `admin_audit_logs` - Nhật ký kiểm toán quản trị

| Cột            | Kiểu          | Ràng buộc     | Mô tả                                       |
| -------------- | ------------- | ------------- | ------------------------------------------- |
| `id`           | `UUID`        | PRIMARY KEY   | ID bản ghi audit                            |
| `action`       | `TEXT`        | NOT NULL      | Hành động quản trị (vd: `UPDATE_USER_RANK`) |
| `admin_id`     | `TEXT`        | NOT NULL      | ID/Email của Admin thực hiện                |
| `admin_email`  | `TEXT`        |               | Email của Admin                             |
| `target_id`    | `TEXT`        |               | ID đối tượng bị tác động                    |
| `target_email` | `TEXT`        |               | Email đối tượng bị tác động                 |
| `ip_address`   | `TEXT`        |               | IP client được giới hạn 64 ký tự (D9-F03)   |
| `user_agent`   | `TEXT`        |               | User-Agent được giới hạn 256 ký tự (D9-F03) |
| `details`      | `JSONB`       | DEFAULT '{}'  | Chi tiết thay đổi (`{ before, after }`)     |
| `created_at`   | `TIMESTAMPTZ` | DEFAULT now() | Thời gian thực hiện                         |

**Index**: `idx_audit_logs_created_at`, `idx_audit_logs_action`, `idx_audit_logs_{admin_email,target_email,target_id}_trgm`  
**Triggers (`20261231120000`)**: `trg_admin_audit_logs_immutable` (`BEFORE UPDATE OR DELETE FOR EACH ROW`) và `trg_admin_audit_logs_no_truncate` (`BEFORE TRUNCATE FOR EACH STATEMENT`) chặn mọi thao tác sửa/xóa với `ERRCODE = '55000'` (kể cả `service_role`).

---

### 2.15 Database Functions & RPC

#### `match_project_knowledge`

Tìm kiếm vector tương đồng (RAG) trong phạm vi một dự án có kiểm soát quyền sở hữu ở tầng SQL (`supabase/migrations/20261230133000_rag_rpc_user_ownership.sql`):

```sql
CREATE OR REPLACE FUNCTION public.match_project_knowledge (
  p_project_id UUID,
  p_user_id TEXT,
  query_embedding VECTOR(3072),
  match_threshold FLOAT DEFAULT 0.7,
  match_count INT DEFAULT 5
)
RETURNS TABLE (
  id UUID,
  document_id UUID,
  filename TEXT,
  content TEXT,
  metadata JSONB,
  similarity FLOAT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
BEGIN
  IF p_user_id IS NULL OR btrim(p_user_id) = '' THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    kc.id,
    kc.document_id,
    kd.filename,
    kc.content,
    kc.metadata,
    1 - (kc.embedding <=> query_embedding) AS similarity
  FROM public.knowledge_chunks kc
  JOIN public.knowledge_documents kd ON kd.id = kc.document_id
  JOIN public.projects p ON p.id = kc.project_id
  WHERE kc.project_id = p_project_id
    AND p.user_id = p_user_id
    AND kd.status = 'ready'
    AND vector_dims(kc.embedding) = 3072
    AND 1 - (kc.embedding <=> query_embedding) > match_threshold
  ORDER BY kc.embedding <=> query_embedding
  LIMIT match_count;
END;
$$;
```

---

## 3. Row Level Security (RLS) & RPC Security Definer (Cycle 2 Audit)

| Bảng                          | RLS Enabled | Policies | Ghi chú                                                                                                                                    |
| ----------------------------- | ----------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `profiles`                    | ✅          | ❌       | Chỉ `service_role` truy cập                                                                                                                |
| `conversations`               | ✅          | ❌       | Chỉ `service_role` truy cập                                                                                                                |
| `messages`                    | ✅          | ❌       | Chỉ `service_role` truy cập                                                                                                                |
| `gems`                        | ✅          | ❌       | Chỉ `service_role` truy cập                                                                                                                |
| `gem_versions`                | ✅          | ❌       | Chỉ `service_role` truy cập                                                                                                                |
| `gem_runs`                    | ✅          | ❌       | Chỉ `service_role` truy cập                                                                                                                |
| `files`                       | ✅          | ❌       | Chỉ `service_role` truy cập (thu hồi permissive policy tại `20261217120000`)                                                               |
| `projects`                    | ✅          | ❌       | Chỉ `service_role` truy cập (`20261217120000`, thay policy `auth.jwt()->>'email'`)                                                         |
| `knowledge_documents`         | ✅          | ❌       | Chỉ `service_role` truy cập (`20261217120000`)                                                                                             |
| `knowledge_chunks`            | ✅          | ❌       | Chỉ `service_role` truy cập (`20261217120000`)                                                                                             |
| `rank_configs`                | ✅          | ✅       | Read-only cho authenticated                                                                                                                |
| `daily_message_counts`        | ✅          | ❌       | Deny-all cho anon/authenticated, chỉ `service_role` & RPCs                                                                                 |
| `daily_live_usage`            | ✅          | ❌       | Deny-all cho anon/authenticated (`20261217180000`), đếm giây dùng Dictation / Live 1 / Live Duplex theo UTC date qua `service_role` & RPC  |
| `user_byok_keys`              | ✅          | ❌       | Deny-all cho anon/authenticated (`20261218230000`), kho BYOK mã hóa AES-256-GCM (chỉ `service_role`), `CHECK` GCM 3-part hex & `key_hint`  |
| `daily_research_counts`       | ✅          | ❌       | **Legacy (không còn code ứng dụng dùng; chờ D1)** — Deny-all cho anon/authenticated                                                        |
| `research_tasks`              | ✅          | ❌       | **Legacy (không còn code ứng dụng dùng; chờ D1)** — Deny-all cho anon/authenticated                                                        |
| `personas`                    | ✅          | ❌       | Đã xóa 5 permissive policies, chỉ `service_role` truy cập                                                                                  |
| `admin_audit_logs`            | ✅          | ❌       | Chỉ `service_role` truy cập; khóa bất biến `UPDATE`/`DELETE`/`TRUNCATE` (`ERRCODE = '55000'`) (`20261231120000`)                           |
| `daily_ai_telemetry_rollups`  | ✅          | ❌       | Chỉ `service_role` truy cập; tổng hợp thuần quan sát theo `(date, feature, model)` không PII (`20261231120000`)                            |
| `temp_user_ranks`             | ✅          | ❌       | Bảng nội bộ mapping rank, chỉ `service_role`                                                                                               |
| `novelcrafter_stories`        | ✅          | ❌       | Dữ liệu truyện Novelcrafter chuẩn hóa (encrypted AES-256-GCM, gồm `workshop_chat_encrypted` & `plot_matrix_encrypted`), chỉ `service_role` |
| `novelcrafter_chapters`       | ✅          | ❌       | Dữ liệu từng chương + `version` + `content_digest`, chỉ `service_role`                                                                     |
| `novelcrafter_codex_entries`  | ✅          | ❌       | Thẻ Codex 6 danh mục + legacy `world`/`outline` có thứ tự `sort_order`, chỉ `service_role`                                                 |
| `novelcrafter_snapshots`      | ✅          | ❌       | Tối đa 15 snapshot/chương (`word_count`, `created_at_ms`), chỉ `service_role`                                                              |
| `novelcrafter_history_cards`  | ✅          | ❌       | Tối đa 40 thẻ lịch sử AI/truyện, chỉ `service_role`                                                                                        |
| `user_prompt_studio_settings` | ✅          | ❌       | Cài đặt Prompt Studio mã hóa AES-256-GCM + CAS `version`, deny-by-default (`20261223120000`), chỉ `service_role`                           |
| `novelcrafter_trash_items`    | ✅          | ❌       | Thùng rác mềm 30 ngày cho Chương & Codex mã hóa AES-256-GCM (`preview_encrypted` nullable), `ON DELETE CASCADE`, chỉ `service_role`        |

### 3.1 Khóa Hàm RPC SECURITY DEFINER (Hardened in Cycle 2, P1 & D9)

Cả 10 hàm RPC sau đều được thu hồi quyền thực thi từ `PUBLIC`, `anon`, `authenticated` và chỉ cấp riêng cho `service_role`, kèm khóa cứng `search_path` (`public, pg_temp` cho các hàm đếm/dung lượng/telemetry/Novelcrafter và `public, extensions, pg_temp` cho `match_project_knowledge`) để chống Search Path Hijacking:

0. `record_ai_telemetry_rollup(DATE, TEXT, TEXT, TEXT, BIGINT, BIGINT, BIGINT, NUMERIC, BIGINT, BIGINT, BOOLEAN, BOOLEAN)`: Cộng dồn telemetry `gen_ai.*` thuần quan sát vào `daily_ai_telemetry_rollups` (`20261231120000_audit_d9_immutable_logs_and_ai_telemetry.sql`, zero PII / zero token blocking).

1. `increment_daily_message_count(TEXT, DATE)`: Cập nhật biến đếm tin nhắn hàng ngày (legacy).
2. `increment_daily_research_count(TEXT, DATE)`: **Legacy (không còn code ứng dụng dùng; chờ D1)** — Cập nhật biến đếm tác vụ nghiên cứu hàng ngày (cột `rank_configs.daily_research_limit` cũng giữ nguyên dạng legacy).
3. `match_project_knowledge(UUID, TEXT, VECTOR(3072), DOUBLE PRECISION, INTEGER)`: Tìm kiếm vector RAG có ràng buộc `p.user_id = p_user_id` qua `JOIN public.projects` (`20261230133000_rag_rpc_user_ownership.sql`, giữ `extensions` cho toán tử `<=>` của pgvector).
4. `get_project_storage_bytes(UUID, TEXT)`: Tính tổng dung lượng file của dự án có ràng buộc `p.user_id = p_user_id` qua `JOIN public.projects` (`20261230133000_rag_rpc_user_ownership.sql`).
5. `nc_save_story_atomic(...)`: Lưu toàn bộ trạng thái truyện trên 5 bảng chuẩn hóa trong 1 transaction (khóa cố định `conversations` → `novelcrafter_stories` → `novelcrafter_chapters ASC`, kiểm tra optimistic version cấp truyện & từng chương; cập nhật thêm `workshop_chat_encrypted` & `plot_matrix_encrypted` qua JSONB giữ nguyên chữ ký 8 tham số và constraint `novelcrafter_codex_entries_entry_type_check` cho `'character', 'location', 'faction', 'item', 'lore', 'subplot', 'world', 'outline'` theo migration `20261216180000_novelcrafter_phase4_codex_and_workshop.sql`).
6. `nc_patch_chapter_atomic(...)`: Lưu từng phần 1 chương đơn lẻ (`chapter.version` + `story.version`), tính biến thiên `v_delta` trong transaction để bảo vệ destructive-save, giữ nguyên snapshots khi `p_snapshots IS NULL`.
7. `increment_daily_live_usage(TEXT, DATE, TEXT, INTEGER)`: Cộng dồn số giây sử dụng thoại (`dictation`, `live_1`, `live_duplex`) vào `daily_live_usage` theo ngày UTC (`20261217180000_live_voice_quotas_and_usage.sql`, thu hồi hoàn toàn khỏi `PUBLIC`/`anon`/`authenticated`).
8. `try_consume_daily_message_quota(TEXT, DATE, INTEGER)`: Kiểm tra và đặt chỗ nguyên tử 1 lượt tin nhắn hàng ngày (`READ COMMITTED` speculative insert + `ON CONFLICT DO UPDATE ... WHERE count < p_limit`, chặn sớm `p_limit <= 0`, trả `TABLE(allowed, new_count, remaining)`) (`20261228150000_atomic_daily_message_quota.sql`).
9. `release_daily_message_quota(TEXT, DATE)`: Hoàn trả nguyên tử 1 lượt tin nhắn hàng ngày với sàn cứng `>= 0` (`GREATEST(0, COALESCE(count, 0) - 1)`, không tạo hàng ảo) (`20261228150000_atomic_daily_message_quota.sql`).

> [!WARNING]
> Nếu thêm client-side Supabase queries trong tương lai, **PHẢI** tạo RLS policies theo nguyên tắc Deny-by-Default!

---

## 4. Indexes

```sql
-- Profiles
CREATE INDEX idx_profiles_email ON profiles(email);
CREATE INDEX idx_profiles_rank ON profiles(rank);
CREATE INDEX idx_profiles_is_blocked ON profiles(is_blocked) WHERE is_blocked = true;

-- Conversations
CREATE INDEX idx_conversations_user_id ON conversations(user_id);
CREATE INDEX idx_conversations_updated_at ON conversations(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_conversations_user_updated ON public.conversations(user_id, updated_at DESC);

-- Messages
CREATE INDEX idx_messages_conversation_id ON messages(conversation_id);
CREATE INDEX idx_messages_created_at ON messages(created_at);
CREATE INDEX IF NOT EXISTS idx_messages_conversation_created_at ON public.messages(conversation_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_messages_gallery_created_at ON public.messages(created_at DESC, id DESC) WHERE meta IS NOT NULL AND ((meta->>'type' = 'image_gen') OR (meta->>'type' = 'image_edit') OR (meta->>'imageUrl' IS NOT NULL) OR (meta->'attachment'->>'url' IS NOT NULL) OR (meta->'svgAsset'->>'storagePath' IS NOT NULL));
CREATE INDEX IF NOT EXISTS idx_messages_gallery_conv_created ON public.messages(conversation_id, created_at DESC, id DESC) WHERE meta IS NOT NULL AND ((meta->>'type' = 'image_gen') OR (meta->>'type' = 'image_edit') OR (meta->>'imageUrl' IS NOT NULL) OR (meta->'attachment'->>'url' IS NOT NULL) OR (meta->'svgAsset'->>'storagePath' IS NOT NULL));
CREATE INDEX IF NOT EXISTS idx_messages_storage_refs_conv_id ON public.messages(conversation_id, id) WHERE meta IS NOT NULL AND ((meta->'attachment'->>'storagePath' IS NOT NULL) OR (meta->'svgAsset'->>'storagePath' IS NOT NULL) OR (meta->'sourceAsset'->>'storagePath' IS NOT NULL) OR (meta->'layers' IS NOT NULL) OR (meta->'generatedImages' IS NOT NULL));
CREATE INDEX IF NOT EXISTS idx_messages_storage_refs_id ON public.messages(id) WHERE meta IS NOT NULL AND ((meta->'attachment'->>'storagePath' IS NOT NULL) OR (meta->'svgAsset'->>'storagePath' IS NOT NULL) OR (meta->'sourceAsset'->>'storagePath' IS NOT NULL) OR (meta->'layers' IS NOT NULL) OR (meta->'generatedImages' IS NOT NULL));
CREATE UNIQUE INDEX IF NOT EXISTS idx_messages_conv_client_msg_id_unique ON public.messages(conversation_id, (meta->>'clientMessageId')) WHERE (meta->>'clientMessageId') IS NOT NULL AND (meta->>'clientMessageId') <> '';

-- Files
CREATE INDEX idx_files_conversation_id ON files(conversation_id);
CREATE INDEX idx_files_expires_at ON files(expires_at);
CREATE INDEX idx_files_user_id ON files(user_id);
CREATE INDEX IF NOT EXISTS idx_files_message_id ON public.files(message_id) WHERE message_id IS NOT NULL;
-- FK added in 20261230160000_audit_d3_rls_storage_fk_hnsw.sql: files_conversation_id_fkey (ON DELETE CASCADE -> public.conversations(id))

-- Knowledge Chunks & Admin Audit Logs (20261230160000_audit_d3_rls_storage_fk_hnsw.sql)
CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_embedding_halfvec_hnsw ON public.knowledge_chunks USING hnsw ((embedding::halfvec(3072)) halfvec_cosine_ops) WITH (m = 16, ef_construction = 64);
CREATE INDEX IF NOT EXISTS idx_audit_logs_admin_email_trgm ON public.admin_audit_logs USING gin (admin_email gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_audit_logs_target_email_trgm ON public.admin_audit_logs USING gin (target_email gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_audit_logs_target_id_trgm ON public.admin_audit_logs USING gin (target_id gin_trgm_ops);

-- Daily counts
CREATE INDEX idx_daily_message_counts_user_date ON daily_message_counts(user_id, date);
```

---

## 5. Triggers

### Auto-update `updated_at`

```sql
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Applied to: profiles, rank_configs, conversations, gems
```

---

## 6. Storage Buckets (Supabase Storage)

### `attachments` & `vikini-attachments` Buckets (`supabase/migrations/20261230160000_audit_d3_rls_storage_fk_hnsw.sql`)

| Thuộc tính           | Giá trị                             | Ghi chú                                                                                                                                              |
| -------------------- | ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id` / `name`        | `attachments`, `vikini-attachments` | `attachments` lưu ảnh/SVG/layer của Image Studio; `vikini-attachments` là bucket mặc định của `fileService.server.ts` và `geminiFiles.server.ts`     |
| `public`             | `false`                             | Đã khóa riêng tư hoàn toàn; mọi URL đọc qua signed URL `3600s` (`storageSigning.server.ts`, `studioStorageUpload.server.ts`), `0` `getPublicUrl()`   |
| `allowed_mime_types` | Whitelist MIME an toàn              | Đã gỡ `text/javascript`, `text/css`, `text/typescript`, `text/tsx`, `text/jsx`; tệp code/web trung hòa thành `text/plain` + `{ download: filename }` |
| `file_size_limit`    | `104857600` (`100 MiB`)             | Trần upload cấp bucket áp dụng cho cả hai bucket                                                                                                     |
