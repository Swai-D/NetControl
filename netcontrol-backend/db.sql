-- Schema Definition for NetControl Premium Router OS & Micro-ISP Engine

-- 1. Table for keeping track of generated vouchers
CREATE TABLE IF NOT EXISTS vouchers (
    id SERIAL PRIMARY KEY,
    code VARCHAR(50) UNIQUE NOT NULL,
    plan_name VARCHAR(100) NOT NULL,
    price INT NOT NULL,
    duration_hours INT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    expires_at TIMESTAMP NULL,
    status VARCHAR(20) DEFAULT 'unused', -- 'unused', 'active', 'expired'
    used_by VARCHAR(50) NULL -- MAC address of the device using this voucher
);

-- 2. Table for keeping track of active sessions (whitelisted devices)
CREATE TABLE IF NOT EXISTS active_sessions (
    id SERIAL PRIMARY KEY,
    voucher_code VARCHAR(50) NULL REFERENCES vouchers(code) ON DELETE SET NULL,
    mac_address VARCHAR(50) UNIQUE NOT NULL,
    device_name VARCHAR(100) NOT NULL,
    plan_name VARCHAR(100) NOT NULL,
    start_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    end_time TIMESTAMP NOT NULL,
    data_used VARCHAR(20) DEFAULT '0.0 GB',
    status VARCHAR(20) DEFAULT 'active' -- 'active', 'terminated'
);
-- Safety for databases created before voucher_code existed on this table:
ALTER TABLE active_sessions ADD COLUMN IF NOT EXISTS voucher_code VARCHAR(50);

-- 3. Captive portal on/off — single-row settings table
CREATE TABLE IF NOT EXISTS hotspot_settings (
    id INT PRIMARY KEY DEFAULT 1,
    captive_portal_enabled BOOLEAN DEFAULT FALSE,
    CONSTRAINT single_row CHECK (id = 1)
);
INSERT INTO hotspot_settings (id, captive_portal_enabled) VALUES (1, FALSE) ON CONFLICT (id) DO NOTHING;

-- 4. Devices always allowed through captive portal (admin/family devices)
CREATE TABLE IF NOT EXISTS always_allowed_macs (
    mac_address VARCHAR(50) PRIMARY KEY,
    added_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 5. Traffic history snapshots — periodic recordings to compute real
-- Today/Week/Month/Peak historical summaries (replaces hardcoded fake stats)
CREATE TABLE IF NOT EXISTS traffic_snapshots (
    id SERIAL PRIMARY KEY,
    recorded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    rx_bytes BIGINT NOT NULL,
    tx_bytes BIGINT NOT NULL,
    delta_rx_bytes BIGINT NOT NULL DEFAULT 0,
    delta_tx_bytes BIGINT NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_traffic_snapshots_recorded_at ON traffic_snapshots (recorded_at);

-- Insert some mock vouchers for initial dashboard usage if empty
INSERT INTO vouchers (code, plan_name, price, duration_hours, status)
VALUES 
('NC-500-7X92', 'TSh 500 - 24 Hours', 500, 24, 'unused'),
('NC-500-7X93', 'TSh 500 - 24 Hours', 500, 24, 'active'),
('NC-1000-8Y41', 'TSh 1,000 - 3 Days', 1000, 72, 'active'),
('NC-500-9Z56', 'TSh 500 - 24 Hours', 500, 24, 'expired'),
('NC-5000-3A78', 'TSh 5,000 - 30 Days', 5000, 720, 'active'),
('NC-2000-2B34', 'TSh 2,000 - 7 Days', 2000, 168, 'active'),
('NC-500-4C91', 'TSh 500 - 24 Hours', 500, 24, 'unused')
ON CONFLICT (code) DO NOTHING;