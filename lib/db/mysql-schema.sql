-- Turnkey 360 (Kanak Turnkey) - Native MySQL 8.0 Schema (67 Tables)
SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;



CREATE TABLE IF NOT EXISTS `audit_logs` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `user_id` INT,
  `activity` VARCHAR(255) NOT NULL,
  `resource_type` VARCHAR(64) NOT NULL,
  `resource_id` INT,
  `ip_address` VARCHAR(64),
  `status` VARCHAR(32) NOT NULL DEFAULT 'success',
  `metadata` TEXT,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_audit_logs_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `bank_reconciliations` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `statement_date` DATE NOT NULL,
  `bank_name` VARCHAR(128) NOT NULL DEFAULT 'HDFC Bank',
  `account_number` VARCHAR(64) NOT NULL,
  `transaction_reference` VARCHAR(128) NOT NULL,
  `description` TEXT,
  `debit_amount` DECIMAL(14,2) DEFAULT 0,
  `credit_amount` DECIMAL(14,2) DEFAULT 0,
  `matched_type` VARCHAR(32),
  `matched_entity_id` INT,
  `status` VARCHAR(24) NOT NULL DEFAULT 'unmatched',
  `match_confidence` DECIMAL(5,2),
  `reconciled_by_id` INT,
  `reconciled_at` DATETIME,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_bank_reconciliations_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `boq_items` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `boq_id` INT NOT NULL,
  `item_name` VARCHAR(255) NOT NULL,
  `category` VARCHAR(128),
  `quantity` DECIMAL(14,2) NOT NULL,
  `unit` VARCHAR(32),
  `unit_price` DECIMAL(14,2) NOT NULL,
  `tax_percent` DECIMAL(6,2) NOT NULL DEFAULT 0,
  `margin_percent` DECIMAL(6,2) NOT NULL DEFAULT 0,
  `total_price` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `sort_order` INT NOT NULL DEFAULT 0,
  INDEX `idx_boq_items_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `boq_takeoffs` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `project_id` INT,
  `title` VARCHAR(255) NOT NULL,
  `prompt_text` TEXT NOT NULL,
  `space_type` VARCHAR(64) NOT NULL DEFAULT 'commercial_office',
  `carpet_area_sqft` DECIMAL(10,2) NOT NULL,
  `estimated_cost` DECIMAL(14,2) NOT NULL,
  `takeoff_items_json` LONGTEXT NOT NULL,
  `status` VARCHAR(24) NOT NULL DEFAULT 'generated',
  `created_by_id` INT,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_boq_takeoffs_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `boqs` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `lead_id` INT NOT NULL,
  `version` INT NOT NULL DEFAULT 1,
  `status` VARCHAR(32) NOT NULL DEFAULT 'draft',
  `subtotal` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `tax_total` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `margin_total` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `grand_total` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `created_by_id` INT,
  `approved_by_id` INT,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_boqs_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `branches` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `code` VARCHAR(32) NOT NULL,
  `name` VARCHAR(128) NOT NULL,
  `city` VARCHAR(64) NOT NULL,
  `state` VARCHAR(64) NOT NULL,
  `gstin` VARCHAR(32) NOT NULL,
  `address` TEXT,
  `phone` VARCHAR(32),
  `email` VARCHAR(128),
  `is_headquarters` TINYINT(1) NOT NULL DEFAULT 0,
  `status` VARCHAR(24) NOT NULL DEFAULT 'active',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_branches_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `budget_items` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `project_id` INT NOT NULL,
  `cost_code` VARCHAR(64) NOT NULL,
  `description` VARCHAR(255) NOT NULL,
  `budgeted` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `actual` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `committed` DECIMAL(14,2) NOT NULL DEFAULT 0,
  INDEX `idx_budget_items_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `client_dlp_defects` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `project_id` INT NOT NULL,
  `defect_number` VARCHAR(64) NOT NULL,
  `title` VARCHAR(255) NOT NULL,
  `location` VARCHAR(128) NOT NULL,
  `trade` VARCHAR(64) NOT NULL DEFAULT 'Civil',
  `description` TEXT NOT NULL,
  `photo_url` LONGTEXT,
  `severity` VARCHAR(16) NOT NULL DEFAULT 'minor',
  `reported_by_client_name` VARCHAR(128),
  `reported_date` DATE NOT NULL,
  `rectified_date` DATE,
  `rectification_notes` TEXT,
  `rectified_photo_url` LONGTEXT,
  `status` VARCHAR(24) NOT NULL DEFAULT 'reported',
  `assigned_to_id` INT,
  `rectified_by_id` INT,
  `verified_by_client_at` DATETIME,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_client_dlp_defects_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `client_handover_items` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `project_id` INT NOT NULL,
  `category` VARCHAR(64) NOT NULL,
  `title` VARCHAR(255) NOT NULL,
  `document_url` LONGTEXT NOT NULL,
  `vendor_name` VARCHAR(128),
  `warranty_period_years` DECIMAL(4,1),
  `verified` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_client_handover_items_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `client_material_approvals` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `project_id` INT NOT NULL,
  `category` VARCHAR(64) NOT NULL,
  `item_description` VARCHAR(255) NOT NULL,
  `brand_specification` VARCHAR(255) NOT NULL,
  `sample_photo_url` LONGTEXT,
  `location_tag` VARCHAR(128),
  `client_status` VARCHAR(32) NOT NULL DEFAULT 'pending',
  `client_remarks` TEXT,
  `client_action_at` DATETIME,
  `submitted_by_id` INT,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_client_material_approvals_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `client_rfis` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `project_id` INT NOT NULL,
  `rfi_number` VARCHAR(64) NOT NULL,
  `subject` VARCHAR(255) NOT NULL,
  `category` VARCHAR(64) NOT NULL DEFAULT 'general',
  `question` TEXT NOT NULL,
  `proposed_solution` TEXT,
  `drawing_reference` VARCHAR(128),
  `client_contact_name` VARCHAR(128),
  `client_contact_email` VARCHAR(128),
  `priority` VARCHAR(16) NOT NULL DEFAULT 'medium',
  `due_date` DATE,
  `status` VARCHAR(24) NOT NULL DEFAULT 'submitted',
  `submitted_by_id` INT,
  `response` TEXT,
  `responded_by_id` INT,
  `responded_at` DATETIME,
  `closed_at` DATETIME,
  `attachments` LONGTEXT,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_client_rfis_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `communications` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `project_id` INT,
  `stakeholder_id` INT,
  `communication_type` VARCHAR(32) NOT NULL,
  `subject` VARCHAR(255) NOT NULL,
  `content` LONGTEXT,
  `communication_date` DATETIME NOT NULL,
  `participants` TEXT,
  `created_by_id` INT,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_communications_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `company_settings` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `company_name` VARCHAR(255) NOT NULL DEFAULT 'Turnkey Workspace',
  `legal_entity_type` VARCHAR(128) DEFAULT 'Private Limited',
  `gstin` VARCHAR(32) DEFAULT '',
  `pan` VARCHAR(32) DEFAULT '',
  `cin` VARCHAR(64) DEFAULT '',
  `email` VARCHAR(255) DEFAULT '',
  `phone` VARCHAR(64) DEFAULT '',
  `website` VARCHAR(255) DEFAULT '',
  `address` TEXT,
  `city` VARCHAR(128) DEFAULT 'Mumbai',
  `state` VARCHAR(128) DEFAULT 'Maharashtra',
  `pincode` VARCHAR(32) DEFAULT '400076',
  `country` VARCHAR(128) DEFAULT 'India',
  `bank_name` VARCHAR(128) DEFAULT 'HDFC Bank',
  `bank_account_name` VARCHAR(255) DEFAULT '',
  `bank_account_number` VARCHAR(64) DEFAULT '',
  `bank_ifsc` VARCHAR(32) DEFAULT '',
  `bank_branch` VARCHAR(128) DEFAULT '',
  `currency` VARCHAR(16) DEFAULT 'INR',
  `currency_symbol` VARCHAR(8) DEFAULT '₹',
  `logo_url` LONGTEXT,
  `terms_and_conditions` LONGTEXT,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_company_settings_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `cpm_schedule_tasks` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `project_id` INT NOT NULL,
  `wbs_code` VARCHAR(32) NOT NULL,
  `name` VARCHAR(255) NOT NULL,
  `trade` VARCHAR(64) NOT NULL,
  `duration_days` INT NOT NULL DEFAULT 1,
  `planned_start` DATE NOT NULL,
  `planned_finish` DATE NOT NULL,
  `actual_start` DATE,
  `actual_finish` DATE,
  `progress_percent` DECIMAL(5,2) NOT NULL DEFAULT 0.00,
  `predecessor_ids` TEXT,
  `early_start` INT NOT NULL DEFAULT 0,
  `early_finish` INT NOT NULL DEFAULT 0,
  `late_start` INT NOT NULL DEFAULT 0,
  `late_finish` INT NOT NULL DEFAULT 0,
  `total_float` INT NOT NULL DEFAULT 0,
  `is_critical` TINYINT(1) NOT NULL DEFAULT 0,
  `status` VARCHAR(24) NOT NULL DEFAULT 'not_started',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_cpm_schedule_tasks_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `documents` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `project_id` INT NOT NULL,
  `file_name` VARCHAR(255) NOT NULL,
  `file_type` VARCHAR(255),
  `file_size` INT,
  `file_url` LONGTEXT,
  `category` VARCHAR(32) NOT NULL DEFAULT 'general',
  `version` INT NOT NULL DEFAULT 1,
  `status` VARCHAR(16) NOT NULL DEFAULT 'active',
  `uploaded_by_id` INT,
  `uploaded_at` DATETIME NOT NULL,
  INDEX `idx_documents_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `domain_configs` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `domain_key` VARCHAR(64) NOT NULL UNIQUE,
  `label` VARCHAR(128) NOT NULL,
  `description` TEXT,
  `default_modules` JSON NOT NULL,
  `terminology` JSON NOT NULL,
  `presets` JSON NOT NULL,
  `default_roles` JSON NOT NULL,
  `is_system` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `drawing_punch_pins` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `document_id` INT NOT NULL,
  `punch_list_item_id` INT NOT NULL,
  `project_id` INT NOT NULL,
  `x_percent` DECIMAL(6,2) NOT NULL,
  `y_percent` DECIMAL(6,2) NOT NULL,
  `trade` VARCHAR(32) NOT NULL DEFAULT 'General',
  `pin_number` INT,
  `created_by_id` INT,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_drawing_punch_pins_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `drawings` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `lead_id` INT NOT NULL,
  `file_name` VARCHAR(255) NOT NULL,
  `file_type` VARCHAR(255),
  `file_size` INT,
  `file_url` LONGTEXT,
  `version` INT NOT NULL DEFAULT 1,
  `status` VARCHAR(32) NOT NULL DEFAULT 'draft',
  `reviewer_comments` TEXT,
  `uploaded_by_id` INT,
  `reviewed_by_id` INT,
  `uploaded_at` DATETIME NOT NULL,
  INDEX `idx_drawings_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `equipment` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `asset_code` VARCHAR(32) NOT NULL,
  `name` VARCHAR(255) NOT NULL,
  `category` VARCHAR(64) NOT NULL,
  `ownership_type` VARCHAR(32) NOT NULL DEFAULT 'hired',
  `vendor_id` INT,
  `rate_type` VARCHAR(32) NOT NULL DEFAULT 'daily',
  `rate` DECIMAL(12,2) NOT NULL DEFAULT 0,
  `project_id` INT,
  `operator_name` VARCHAR(128),
  `status` VARCHAR(32) NOT NULL DEFAULT 'operational',
  `created_by_id` INT,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_equipment_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `equipment_usage_logs` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `equipment_id` INT NOT NULL,
  `project_id` INT NOT NULL,
  `log_date` DATE NOT NULL,
  `hours_operated` DECIMAL(6,2) NOT NULL DEFAULT 0,
  `fuel_consumed_liters` DECIMAL(8,2) DEFAULT 0,
  `fuel_cost` DECIMAL(10,2) DEFAULT 0,
  `breakdown_hours` DECIMAL(6,2) DEFAULT 0,
  `operator_name` VARCHAR(128),
  `remarks` TEXT,
  `logged_by_id` INT,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_equipment_usage_logs_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `erp_integrations` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `profile_key` VARCHAR(64) NOT NULL,
  `name` VARCHAR(128) NOT NULL,
  `provider_type` VARCHAR(64) NOT NULL DEFAULT 'generic',
  `format` VARCHAR(24) NOT NULL DEFAULT 'json',
  `webhook_url` VARCHAR(512),
  `auth_header_name` VARCHAR(64) DEFAULT 'Authorization',
  `ledger_mapping_json` JSON NOT NULL,
  `field_mapping_json` JSON NOT NULL,
  `is_default` TINYINT(1) NOT NULL DEFAULT 0,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_erp_integrations_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `erp_webhooks` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `integration_id` INT,
  `name` VARCHAR(128) NOT NULL,
  `target_url` VARCHAR(512) NOT NULL,
  `secret_hash` VARCHAR(512) NOT NULL,
  `secret_preview` VARCHAR(24) NOT NULL,
  `events` JSON NOT NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `last_delivery_at` DATETIME,
  `last_status_code` INT,
  `last_error` TEXT,
  `failure_count` INT NOT NULL DEFAULT 0,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_erp_webhooks_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `expenses` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `project_id` INT NOT NULL,
  `description` VARCHAR(255) NOT NULL,
  `amount` DECIMAL(14,2) NOT NULL,
  `category` VARCHAR(32) NOT NULL,
  `expense_date` DATE NOT NULL,
  `receipt_url` LONGTEXT,
  `status` VARCHAR(32) NOT NULL DEFAULT 'draft',
  `payment_mode` VARCHAR(32) NOT NULL DEFAULT 'petty_cash',
  `vendor_or_shop_name` VARCHAR(255),
  `bill_reference_number` VARCHAR(64),
  `material_name` VARCHAR(255),
  `material_quantity` DECIMAL(14,2),
  `material_unit` VARCHAR(32),
  `credited_to_inventory` TINYINT(1) NOT NULL DEFAULT 0,
  `submitted_by_id` INT,
  `approved_by_id` INT,
  `approved_at` DATETIME,
  `rejected_by_id` INT,
  `rejected_at` DATETIME,
  `rejection_reason` TEXT,
  `settled_by_id` INT,
  `settled_at` DATETIME,
  `settlement_reference` VARCHAR(128),
  `external_erp_ref` VARCHAR(128),
  `synced_at` DATETIME,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_expenses_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `financial_instruments` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `project_id` INT,
  `instrument_type` VARCHAR(32) NOT NULL,
  `bg_sub_type` VARCHAR(32),
  `amount` DECIMAL(14,2) NOT NULL,
  `issue_date` DATE,
  `expiry_date` DATE,
  `release_date` DATE,
  `bank_name` VARCHAR(255),
  `reference_number` VARCHAR(128),
  `retention_percent` DECIMAL(6,2),
  `status` VARCHAR(32) NOT NULL DEFAULT 'active',
  `notes` TEXT,
  `created_by_id` INT,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_financial_instruments_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `invoices` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `project_id` INT NOT NULL,
  `invoice_number` VARCHAR(64) NOT NULL,
  `client_name` VARCHAR(255) NOT NULL,
  `amount` DECIMAL(14,2) NOT NULL,
  `invoice_date` DATE NOT NULL,
  `due_date` DATE NOT NULL,
  `payment_date` DATE,
  `reconciled` TINYINT(1) NOT NULL DEFAULT 0,
  `status` VARCHAR(32) NOT NULL DEFAULT 'draft',
  `ra_bill_id` INT,
  `gstin` VARCHAR(32),
  `tax_rate` DECIMAL(5,2) DEFAULT 18.00,
  `tax_amount` DECIMAL(14,2) DEFAULT 0,
  `total_with_tax` DECIMAL(14,2),
  `sent_date` DATE,
  `payment_reminders_count` INT NOT NULL DEFAULT 0,
  `last_reminder_date` DATETIME,
  `reminder_notes` TEXT,
  `payment_reference` VARCHAR(128),
  `tds_amount` DECIMAL(14,2) DEFAULT 0,
  `net_received_amount` DECIMAL(14,2),
  `reconciled_at` DATETIME,
  `reconciled_by_id` INT,
  `closed_at` DATETIME,
  `external_erp_ref` VARCHAR(128),
  `synced_at` DATETIME,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_invoices_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `lead_activities` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `lead_id` INT NOT NULL,
  `activity_type` VARCHAR(64) NOT NULL,
  `title` VARCHAR(255) NOT NULL,
  `description` TEXT,
  `created_by_id` INT,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_lead_activities_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `leads` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `lead_number` VARCHAR(64) NOT NULL,
  `customer_name` VARCHAR(255) NOT NULL,
  `company` VARCHAR(255),
  `contact_email` VARCHAR(255),
  `contact_phone` VARCHAR(64),
  `project_type` VARCHAR(128),
  `location` VARCHAR(255),
  `budget_estimate` DECIMAL(14,2),
  `lead_source` VARCHAR(128),
  `status` VARCHAR(32) NOT NULL DEFAULT 'new',
  `stage` VARCHAR(32) NOT NULL DEFAULT 'lead_creation',
  `priority` VARCHAR(16) NOT NULL DEFAULT 'medium',
  `owner_id` INT,
  `expected_closure_date` DATE,
  `won_project_id` INT,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `notes` TEXT,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_leads_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `material_request_items` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `mr_id` INT NOT NULL,
  `material_name` VARCHAR(255) NOT NULL,
  `quantity` DECIMAL(14,2) NOT NULL,
  `unit` VARCHAR(32) NOT NULL,
  `specification` TEXT,
  `required_by_date` DATE,
  INDEX `idx_material_request_items_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `material_requests` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `project_id` INT NOT NULL,
  `title` VARCHAR(255) NOT NULL,
  `description` TEXT,
  `quantity` DECIMAL(14,2) NOT NULL,
  `unit` VARCHAR(32) NOT NULL,
  `status` VARCHAR(32) NOT NULL DEFAULT 'pending',
  `priority` VARCHAR(16) NOT NULL DEFAULT 'medium',
  `required_by_date` DATE,
  `rejection_reason` TEXT,
  `approved_by_id` INT,
  `approved_at` DATETIME,
  `site_stock_at_request` DECIMAL(14,2),
  `warehouse_stock_at_request` DECIMAL(14,2),
  `to_procure_quantity` DECIMAL(14,2),
  `created_by_id` INT,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_material_requests_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `materials` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `project_id` INT,
  `name` VARCHAR(255) NOT NULL,
  `description` TEXT,
  `unit` VARCHAR(32) NOT NULL,
  `location_type` VARCHAR(32) NOT NULL DEFAULT 'site',
  `location_name` VARCHAR(128),
  `quantity_on_hand` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `quantity_committed` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `quantity_consumed` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `minimum_stock` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `reorder_level` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `unit_cost` DECIMAL(14,2) DEFAULT 0,
  INDEX `idx_materials_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `measurement_book_items` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `mb_id` INT NOT NULL,
  `boq_item_id` INT,
  `task_id` INT,
  `description` TEXT NOT NULL,
  `location_tag` VARCHAR(255),
  `nos` DECIMAL(10,2) DEFAULT 1,
  `length` DECIMAL(14,3),
  `breadth` DECIMAL(14,3),
  `depth` DECIMAL(14,3),
  `calculated_qty` DECIMAL(14,3),
  `unit` VARCHAR(32) NOT NULL,
  `is_deduction` TINYINT(1) DEFAULT 0,
  `verified_qty` DECIMAL(14,3),
  `previous_qty` DECIMAL(14,3) DEFAULT 0,
  `sort_order` INT DEFAULT 0,
  INDEX `idx_measurement_book_items_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `measurement_books` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `project_id` INT NOT NULL,
  `ra_bill_id` INT,
  `subcontractor_id` INT,
  `mb_number` VARCHAR(64) NOT NULL,
  `date` DATE NOT NULL,
  `status` VARCHAR(32) NOT NULL DEFAULT 'draft',
  `submitted_at` DATETIME,
  `verified_by_id` INT,
  `verified_at` DATETIME,
  `created_by_id` INT,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_measurement_books_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `meetings` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `project_id` INT NOT NULL,
  `title` VARCHAR(255) NOT NULL,
  `meeting_date` DATETIME NOT NULL,
  `duration` INT NOT NULL DEFAULT 60,
  `location` VARCHAR(255),
  `agenda` TEXT,
  `minutes` TEXT,
  `participants` TEXT,
  `created_by_id` INT,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_meetings_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `negotiations` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `lead_id` INT NOT NULL,
  `round_number` INT NOT NULL DEFAULT 1,
  `revised_amount` DECIMAL(14,2),
  `discount_percent` DECIMAL(6,2),
  `status` VARCHAR(32) NOT NULL DEFAULT 'pending',
  `requires_approval` TINYINT(1) NOT NULL DEFAULT 0,
  `notes` TEXT,
  `created_by_id` INT,
  `approved_by_id` INT,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_negotiations_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `non_conformance_reports` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `project_id` INT NOT NULL,
  `ncr_number` VARCHAR(32) NOT NULL,
  `title` VARCHAR(255) NOT NULL,
  `description` TEXT,
  `trade` VARCHAR(32) NOT NULL,
  `severity` VARCHAR(16) NOT NULL DEFAULT 'minor',
  `cost_impact` DECIMAL(12,2) NOT NULL DEFAULT 0,
  `attributed_to` VARCHAR(128),
  `root_cause_analysis` TEXT,
  `corrective_action` TEXT,
  `status` VARCHAR(24) NOT NULL DEFAULT 'open',
  `raised_by_id` INT,
  `closed_by_id` INT,
  `closed_at` DATETIME,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_non_conformance_reports_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `notifications` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `user_id` INT,
  `notification_type` VARCHAR(64) NOT NULL,
  `title` VARCHAR(255) NOT NULL,
  `message` TEXT,
  `link` VARCHAR(500),
  `is_read` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_notifications_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `platform_admins` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `email` VARCHAR(255) NOT NULL UNIQUE,
  `name` VARCHAR(255) NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `password_salt` VARCHAR(64) NOT NULL,
  `status` VARCHAR(24) NOT NULL DEFAULT 'active',
  `last_login_at` DATETIME,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `platform_audit_logs` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `actor_email` VARCHAR(255) NOT NULL,
  `actor_type` VARCHAR(32) NOT NULL DEFAULT 'platform_admin',
  `action` VARCHAR(128) NOT NULL,
  `target_tenant_id` INT,
  `details_json` JSON,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `project_risk_assessments` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `project_id` INT NOT NULL,
  `risk_score` INT NOT NULL DEFAULT 20,
  `risk_category` VARCHAR(32) NOT NULL DEFAULT 'low',
  `cpi` DECIMAL(5,2) NOT NULL DEFAULT 1.00,
  `spi` DECIMAL(5,2) NOT NULL DEFAULT 1.00,
  `schedule_health` VARCHAR(32) NOT NULL DEFAULT 'on_track',
  `budget_health` VARCHAR(32) NOT NULL DEFAULT 'within_budget',
  `top_risk_factors` TEXT,
  `recommended_mitigations` TEXT,
  `assessed_at` DATETIME NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_project_risk_assessments_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `projects` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `name` VARCHAR(255) NOT NULL,
  `type` VARCHAR(128),
  `location` VARCHAR(255),
  `site_lat` DOUBLE,
  `site_lng` DOUBLE,
  `geofence_radius_meters` INT DEFAULT 250,
  `client_name` VARCHAR(255),
  `start_date` DATE,
  `end_date` DATE,
  `budget` DECIMAL(14,2),
  `contract_value` DECIMAL(14,2),
  `approved_budget` DECIMAL(14,2),
  `overhead_percent` DECIMAL(5,2) NOT NULL DEFAULT 10.00,
  `project_manager_id` INT,
  `site_engineer_id` INT,
  `site_supervisor_id` INT,
  `qa_engineer_id` INT,
  `storekeeper_id` INT,
  `subcontractor_id` INT,
  `accountant_id` INT,
  `procurement_officer_id` INT,
  `sales_manager_id` INT,
  `client_pmc_id` INT,
  `leadership_assignments` LONGTEXT,
  `branch_id` INT,
  `petty_cash_float` DECIMAL(14,2) DEFAULT 50000.00,
  `description` TEXT,
  `status` VARCHAR(32) NOT NULL DEFAULT 'planning',
  `progress` INT NOT NULL DEFAULT 0,
  `team_size` INT,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `created_by_id` INT,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_projects_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `punch_list_items` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `project_id` INT NOT NULL,
  `title` VARCHAR(255) NOT NULL,
  `description` TEXT,
  `category` VARCHAR(64) NOT NULL DEFAULT 'general',
  `priority` VARCHAR(16) NOT NULL DEFAULT 'medium',
  `status` VARCHAR(32) NOT NULL DEFAULT 'open',
  `assigned_to_id` INT,
  `due_date` DATE,
  `resolved_at` DATETIME,
  `resolved_by_id` INT,
  `created_by_id` INT,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_punch_list_items_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `purchase_orders` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `project_id` INT NOT NULL,
  `vendor_id` INT NOT NULL,
  `po_number` VARCHAR(64) NOT NULL,
  `description` TEXT,
  `total_amount` DECIMAL(14,2) NOT NULL,
  `delivery_date` DATE,
  `delivery_destination` VARCHAR(32) NOT NULL DEFAULT 'site',
  `status` VARCHAR(32) NOT NULL DEFAULT 'draft',
  `inspection_status` VARCHAR(16) NOT NULL DEFAULT 'pending',
  `rfq_id` INT,
  `quotation_id` INT,
  `material_request_id` INT,
  `tracking_number` VARCHAR(128),
  `transporter_name` VARCHAR(255),
  `acknowledgment_date` DATE,
  `follow_up_count` INT NOT NULL DEFAULT 0,
  `last_follow_up_date` DATETIME,
  `follow_up_notes` TEXT,
  `inspected_by_id` INT,
  `inspected_at` DATETIME,
  `inspection_notes` TEXT,
  `grn_number` VARCHAR(64),
  `created_by_id` INT,
  `external_erp_ref` VARCHAR(128),
  `synced_at` DATETIME,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_purchase_orders_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `quality_checklists` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `project_id` INT NOT NULL,
  `trade` VARCHAR(32) NOT NULL,
  `title` VARCHAR(255) NOT NULL,
  `stage` VARCHAR(32) NOT NULL DEFAULT 'execution',
  `is_hold_point` TINYINT(1) NOT NULL DEFAULT 0,
  `status` VARCHAR(24) NOT NULL DEFAULT 'pending',
  `inspected_by_id` INT,
  `inspected_at` DATETIME,
  `remarks` TEXT,
  `photo_urls` LONGTEXT,
  `check_items` LONGTEXT,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_quality_checklists_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `quotations` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `rfq_id` INT NOT NULL,
  `vendor_id` INT NOT NULL,
  `amount` DECIMAL(14,2) NOT NULL,
  `unit_price` DECIMAL(14,2),
  `tax_amount` DECIMAL(14,2),
  `freight_charges` DECIMAL(14,2),
  `delivery_days` INT NOT NULL,
  `payment_terms` VARCHAR(128),
  `notes` TEXT,
  `is_selected` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_quotations_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `ra_bills` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `project_id` INT NOT NULL,
  `bill_number` VARCHAR(64) NOT NULL,
  `description` TEXT,
  `amount` DECIMAL(14,2) NOT NULL,
  `milestone` VARCHAR(255),
  `status` VARCHAR(32) NOT NULL DEFAULT 'draft',
  `work_completion_percent` DECIMAL(5,2),
  `verified_by_id` INT,
  `verified_at` DATETIME,
  `gross_amount` DECIMAL(14,2),
  `retention_percent` DECIMAL(5,2) DEFAULT 5.00,
  `retention_amount` DECIMAL(14,2) DEFAULT 0,
  `advance_deduction` DECIMAL(14,2) DEFAULT 0,
  `net_billable_amount` DECIMAL(14,2),
  `supporting_docs_url` LONGTEXT,
  `pm_approved_by_id` INT,
  `pm_approved_at` DATETIME,
  `submitted_by_id` INT,
  `submitted_at` DATETIME,
  `client_certified_at` DATETIME,
  `paid_at` DATETIME,
  `revision_remarks` TEXT,
  `invoice_id` INT,
  `created_by_id` INT,
  `external_erp_ref` VARCHAR(128),
  `synced_at` DATETIME,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_ra_bills_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `retention_records` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `project_id` INT NOT NULL,
  `entity_type` VARCHAR(32) NOT NULL DEFAULT 'client',
  `entity_id` INT,
  `ra_bill_id` INT,
  `bill_number` VARCHAR(64) NOT NULL,
  `gross_bill_amount` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `retention_percent` DECIMAL(5,2) NOT NULL DEFAULT 5.00,
  `retention_amount` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `withheld_date` DATE NOT NULL,
  `dlp_months` INT DEFAULT 12,
  `maturity_date` DATE,
  `release_stage` VARCHAR(32) DEFAULT 'stage_1_handover',
  `released_amount` DECIMAL(14,2) DEFAULT 0,
  `status` VARCHAR(24) NOT NULL DEFAULT 'withheld',
  `released_at` DATETIME,
  `released_by_id` INT,
  `release_reference` VARCHAR(128),
  `notes` TEXT,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_retention_records_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `rfqs` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `project_id` INT NOT NULL,
  `material_request_id` INT,
  `title` VARCHAR(255) NOT NULL,
  `description` TEXT,
  `status` VARCHAR(32) NOT NULL DEFAULT 'draft',
  `deadline_date` DATE,
  `terms_and_conditions` TEXT,
  `invited_vendor_ids` TEXT,
  `created_by_id` INT,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_rfqs_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `roles` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `key` VARCHAR(64) NOT NULL,
  `name` VARCHAR(128) NOT NULL,
  `description` TEXT,
  `is_system` TINYINT(1) NOT NULL DEFAULT 0,
  `permissions` JSON NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_roles_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `safety_briefings` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `project_id` INT NOT NULL,
  `briefing_date` DATE NOT NULL,
  `topic` VARCHAR(128) NOT NULL,
  `conducted_by_id` INT,
  `attendee_count` INT NOT NULL DEFAULT 0,
  `key_notes` TEXT,
  `photo_url` LONGTEXT,
  `status` VARCHAR(16) NOT NULL DEFAULT 'conducted',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_safety_briefings_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `site_visits` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `lead_id` INT NOT NULL,
  `visit_date` DATE NOT NULL,
  `visit_time` VARCHAR(16),
  `engineer_id` INT,
  `site_address` TEXT,
  `latitude` DOUBLE,
  `longitude` DOUBLE,
  `measurements` TEXT,
  `observations` TEXT,
  `status` VARCHAR(32) NOT NULL DEFAULT 'pending',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_site_visits_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `stakeholders` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `project_id` INT NOT NULL,
  `name` VARCHAR(255) NOT NULL,
  `email` VARCHAR(255),
  `phone` VARCHAR(64),
  `organization` VARCHAR(255),
  `role` VARCHAR(128),
  `access_level` VARCHAR(16) NOT NULL DEFAULT 'read',
  INDEX `idx_stakeholders_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `stock_transfers` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `transfer_number` VARCHAR(64) NOT NULL,
  `material_name` VARCHAR(255) NOT NULL,
  `from_project_id` INT,
  `to_project_id` INT NOT NULL,
  `quantity` DECIMAL(14,2) NOT NULL,
  `unit` VARCHAR(32) NOT NULL,
  `status` VARCHAR(32) NOT NULL DEFAULT 'pending',
  `dispatch_date` DATETIME,
  `received_date` DATETIME,
  `notes` TEXT,
  `created_by_id` INT,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_stock_transfers_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `subcontractor_work_order_items` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `wo_id` INT NOT NULL,
  `boq_item_id` INT,
  `item_code` VARCHAR(64),
  `description` TEXT NOT NULL,
  `quantity` DECIMAL(14,3) NOT NULL,
  `unit` VARCHAR(32) NOT NULL,
  `unit_rate` DECIMAL(14,2) NOT NULL,
  `total_amount` DECIMAL(14,2) NOT NULL,
  `remarks` TEXT,
  INDEX `idx_subcontractor_work_order_items_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `subcontractor_work_orders` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `wo_number` VARCHAR(64) NOT NULL,
  `project_id` INT NOT NULL,
  `subcontractor_id` INT,
  `vendor_id` INT,
  `trade` VARCHAR(64) NOT NULL,
  `title` VARCHAR(255) NOT NULL,
  `scope_of_work` TEXT,
  `contract_amount` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `retention_percent` DECIMAL(5,2) NOT NULL DEFAULT 5.00,
  `tds_rate_percent` DECIMAL(5,2) NOT NULL DEFAULT 2.00,
  `mobilization_advance` DECIMAL(14,2) DEFAULT 0,
  `start_date` DATE,
  `end_date` DATE,
  `status` VARCHAR(32) NOT NULL DEFAULT 'draft',
  `issued_at` DATETIME,
  `accepted_at` DATETIME,
  `completed_at` DATETIME,
  `terminated_at` DATETIME,
  `approved_by_id` INT,
  `terms_and_conditions` TEXT,
  `created_by_id` INT,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_subcontractor_work_orders_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `task_template_items` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `template_id` INT NOT NULL,
  `title` VARCHAR(255) NOT NULL,
  `description` TEXT,
  `phase` VARCHAR(128),
  `priority` VARCHAR(16) NOT NULL DEFAULT 'medium',
  `estimated_days` INT,
  `sort_order` INT NOT NULL DEFAULT 0,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_task_template_items_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `task_templates` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `name` VARCHAR(255) NOT NULL,
  `description` TEXT,
  `project_type` VARCHAR(128),
  `is_default` TINYINT(1) NOT NULL DEFAULT 0,
  `created_by_id` INT,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_task_templates_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `tasks` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `project_id` INT NOT NULL,
  `title` VARCHAR(255) NOT NULL,
  `description` TEXT,
  `assigned_to_id` INT,
  `start_date` DATE,
  `end_date` DATE,
  `priority` VARCHAR(16) NOT NULL DEFAULT 'medium',
  `status` VARCHAR(32) NOT NULL DEFAULT 'todo',
  `progress` INT NOT NULL DEFAULT 0,
  `parent_task_id` INT,
  `created_by_id` INT,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_tasks_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `tenant_api_keys` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `name` VARCHAR(128) NOT NULL,
  `key_prefix` VARCHAR(24) NOT NULL,
  `key_hash` VARCHAR(128) NOT NULL UNIQUE,
  `scopes` JSON NOT NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `last_used_at` DATETIME,
  `expires_at` DATETIME,
  `created_by_id` INT,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_tenant_api_keys_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `tenants` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `slug` VARCHAR(64) NOT NULL UNIQUE,
  `name` VARCHAR(255) NOT NULL,
  `domain_key` VARCHAR(64) NOT NULL DEFAULT 'construction',
  `product_title` VARCHAR(128) NOT NULL DEFAULT 'Turnkey 360°',
  `tagline` VARCHAR(255) DEFAULT 'Operations & ERP Suite',
  `plan_tier` VARCHAR(32) NOT NULL DEFAULT 'enterprise',
  `status` VARCHAR(24) NOT NULL DEFAULT 'active',
  `enabled_modules` JSON NOT NULL,
  `terminology_overrides` JSON NOT NULL,
  `presets_json` JSON NOT NULL,
  `contact_email` VARCHAR(255),
  `currency` VARCHAR(16) NOT NULL DEFAULT 'INR',
  `currency_symbol` VARCHAR(8) NOT NULL DEFAULT '₹',
  `locale` VARCHAR(24) NOT NULL DEFAULT 'en-IN',
  `timezone` VARCHAR(64) NOT NULL DEFAULT 'Asia/Kolkata',
  `tax_config_json` JSON,
  `branding_json` JSON,
  `default_petty_cash_float` DECIMAL(14,2) DEFAULT 50000.00,
  `max_users` INT NOT NULL DEFAULT 100,
  `max_projects` INT NOT NULL DEFAULT 50,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `users` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `email` VARCHAR(255) NOT NULL UNIQUE,
  `name` VARCHAR(255) NOT NULL,
  `avatar_url` LONGTEXT,
  `roles` JSON NOT NULL,
  `active_role` VARCHAR(50) NOT NULL DEFAULT 'admin',
  `tenant_id` INT NOT NULL DEFAULT 1,
  `is_super_admin` TINYINT(1) NOT NULL DEFAULT 0,
  `password_hash` VARCHAR(255),
  `password_salt` VARCHAR(64),
  `phone` VARCHAR(64),
  `designation` VARCHAR(128),
  `department` VARCHAR(128),
  `status` VARCHAR(32) NOT NULL DEFAULT 'active',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_users_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `variation_order_items` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `vo_id` INT NOT NULL,
  `description` TEXT NOT NULL,
  `item_type` VARCHAR(32) NOT NULL DEFAULT 'addition',
  `quantity` DECIMAL(14,3) NOT NULL,
  `unit` VARCHAR(32) NOT NULL,
  `unit_rate` DECIMAL(14,2) NOT NULL,
  `amount` DECIMAL(14,2) NOT NULL,
  `boq_ref` VARCHAR(64),
  `remarks` TEXT,
  INDEX `idx_variation_order_items_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `variation_orders` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `project_id` INT NOT NULL,
  `vo_number` VARCHAR(64) NOT NULL,
  `title` VARCHAR(255) NOT NULL,
  `description` TEXT,
  `reason` VARCHAR(64) NOT NULL DEFAULT 'client_request',
  `status` VARCHAR(32) NOT NULL DEFAULT 'draft',
  `submitted_at` DATETIME,
  `submitted_by_id` INT,
  `pm_approved_at` DATETIME,
  `pm_approved_by_id` INT,
  `client_approved_at` DATETIME,
  `client_approved_by_name` VARCHAR(255),
  `client_remarks` TEXT,
  `rejection_reason` TEXT,
  `total_amount` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `days_extension` INT NOT NULL DEFAULT 0,
  `scope_adjustment` TEXT,
  `created_by_id` INT,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_variation_orders_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `vendor_invoices` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `project_id` INT NOT NULL,
  `vendor_id` INT NOT NULL,
  `purchase_order_id` INT,
  `invoice_number` VARCHAR(64) NOT NULL,
  `amount` DECIMAL(14,2) NOT NULL,
  `discrepancy_notes` TEXT,
  `status` VARCHAR(32) NOT NULL DEFAULT 'received',
  `payment_date` DATE,
  `invoice_date` DATE,
  `due_date` DATE,
  `tax_amount` DECIMAL(14,2),
  `po_amount` DECIMAL(14,2),
  `grn_number` VARCHAR(64),
  `is_matched` TINYINT(1) NOT NULL DEFAULT 0,
  `matched_at` DATETIME,
  `discrepancy_type` VARCHAR(64),
  `discrepancy_raised_at` DATETIME,
  `discrepancy_raised_by_id` INT,
  `resolution_notes` TEXT,
  `resolved_at` DATETIME,
  `approved_by_id` INT,
  `approved_at` DATETIME,
  `scheduled_payment_date` DATE,
  `payment_reference` VARCHAR(128),
  `payment_mode` VARCHAR(32) DEFAULT 'neft',
  `paid_amount` DECIMAL(14,2),
  `paid_by_id` INT,
  `external_erp_ref` VARCHAR(128),
  `synced_at` DATETIME,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_vendor_invoices_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `vendors` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `name` VARCHAR(255) NOT NULL,
  `contact_person` VARCHAR(255),
  `email` VARCHAR(255),
  `phone` VARCHAR(64),
  `address` TEXT,
  `category` VARCHAR(128),
  `rating` DECIMAL(3,1) NOT NULL DEFAULT 0,
  `status` VARCHAR(16) NOT NULL DEFAULT 'active',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_vendors_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `worker_attendance` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `worker_id` INT NOT NULL,
  `project_id` INT NOT NULL,
  `attendance_date` DATE NOT NULL,
  `status` VARCHAR(24) NOT NULL DEFAULT 'present',
  `overtime_hours` DECIMAL(5,2) NOT NULL DEFAULT 0,
  `shift` VARCHAR(16) NOT NULL DEFAULT 'day',
  `supervisor_id` INT,
  `remarks` TEXT,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_worker_attendance_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `workers` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `worker_code` VARCHAR(32) NOT NULL,
  `name` VARCHAR(255) NOT NULL,
  `trade` VARCHAR(64) NOT NULL,
  `vendor_id` INT,
  `agency_name` VARCHAR(128),
  `phone` VARCHAR(32),
  `id_proof_type` VARCHAR(32) DEFAULT 'Aadhaar',
  `id_proof_number` VARCHAR(64),
  `esic_number` VARCHAR(64),
  `pf_number` VARCHAR(64),
  `daily_wage_rate` DECIMAL(10,2) NOT NULL DEFAULT 750.00,
  `photo_url` LONGTEXT,
  `status` VARCHAR(24) NOT NULL DEFAULT 'active',
  `created_by_id` INT,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_workers_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `workshop_production_orders` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL DEFAULT 1,
  `project_id` INT NOT NULL,
  `order_number` VARCHAR(64) NOT NULL,
  `title` VARCHAR(255) NOT NULL,
  `unit_type` VARCHAR(64) NOT NULL DEFAULT 'modular_cabinet',
  `quantity` INT NOT NULL DEFAULT 1,
  `material_spec` VARCHAR(255),
  `finish_spec` VARCHAR(255),
  `bom_items_json` JSON,
  `status` VARCHAR(32) NOT NULL DEFAULT 'queued',
  `assigned_to_id` INT,
  `due_date` DATE,
  `dispatched_at` DATETIME,
  `notes` TEXT,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_workshop_production_orders_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;



SET FOREIGN_KEY_CHECKS = 1;
