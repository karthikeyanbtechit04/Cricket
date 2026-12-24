-- Krikbuzz Live: Initial Schema (MySQL 8+)
-- Enforces monotonic per-match seq, loop isolation, unique fan predictions per over,
-- and idempotent scoring columns.

CREATE TABLE IF NOT EXISTS users (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  email VARCHAR(255) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  name VARCHAR(100) NOT NULL,
  role ENUM('fan', 'admin') NOT NULL DEFAULT 'fan',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS matches (
  id VARCHAR(64) NOT NULL,
  title VARCHAR(160) NOT NULL,
  team_a VARCHAR(80) NOT NULL,
  team_b VARCHAR(80) NOT NULL,
  team_a_short VARCHAR(10) NOT NULL,
  team_b_short VARCHAR(10) NOT NULL,
  overs_per_innings TINYINT UNSIGNED NOT NULL DEFAULT 5,
  status ENUM('upcoming', 'live', 'completed') NOT NULL DEFAULT 'live',
  is_demo TINYINT(1) NOT NULL DEFAULT 0,
  current_loop_id BIGINT UNSIGNED NULL,
  current_innings TINYINT UNSIGNED NOT NULL DEFAULT 1,
  current_over INT UNSIGNED NOT NULL DEFAULT 1,
  legal_balls_in_innings INT UNSIGNED NOT NULL DEFAULT 0,
  team_score INT UNSIGNED NOT NULL DEFAULT 0,
  team_wickets TINYINT UNSIGNED NOT NULL DEFAULT 0,
  batting_team VARCHAR(80) NOT NULL,
  bowling_team VARCHAR(80) NOT NULL,
  target_runs INT UNSIGNED NULL,
  last_seq BIGINT UNSIGNED NOT NULL DEFAULT 0,
  toss_text VARCHAR(200) NULL,
  status_text VARCHAR(200) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS match_loops (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  match_id VARCHAR(64) NOT NULL,
  loop_number INT UNSIGNED NOT NULL,
  started_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ended_at TIMESTAMP NULL,
  winner_text VARCHAR(200) NULL,
  summary_json JSON NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_match_loops_number (match_id, loop_number),
  CONSTRAINT fk_match_loops_match FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS balls (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  match_id VARCHAR(64) NOT NULL,
  loop_id BIGINT UNSIGNED NOT NULL,
  seq BIGINT UNSIGNED NOT NULL,
  innings TINYINT UNSIGNED NOT NULL,
  over_number INT UNSIGNED NOT NULL,
  ball_in_over TINYINT UNSIGNED NOT NULL,
  is_legal TINYINT(1) NOT NULL DEFAULT 1,
  batting_team VARCHAR(80) NOT NULL,
  bowling_team VARCHAR(80) NOT NULL,
  batter_name VARCHAR(100) NOT NULL,
  non_striker_name VARCHAR(100) NOT NULL,
  bowler_name VARCHAR(100) NOT NULL,
  runs_batter TINYINT UNSIGNED NOT NULL DEFAULT 0,
  runs_extras TINYINT UNSIGNED NOT NULL DEFAULT 0,
  total_runs TINYINT UNSIGNED NOT NULL DEFAULT 0,
  extra_type ENUM('none', 'wide', 'noball', 'bye', 'legbye') NOT NULL DEFAULT 'none',
  is_wicket TINYINT(1) NOT NULL DEFAULT 0,
  wicket_type VARCHAR(32) NULL,
  dismissed_batter VARCHAR(100) NULL,
  team_score INT UNSIGNED NOT NULL DEFAULT 0,
  team_wickets TINYINT UNSIGNED NOT NULL DEFAULT 0,
  legal_balls_in_innings INT UNSIGNED NOT NULL DEFAULT 0,
  overs_text VARCHAR(12) NOT NULL,
  run_rate DECIMAL(6, 2) NOT NULL DEFAULT 0.00,
  event_label VARCHAR(16) NOT NULL,
  commentary TEXT NOT NULL,
  commentary_source ENUM('template', 'ai') NOT NULL DEFAULT 'template',
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_balls_match_seq (match_id, seq),
  KEY idx_balls_replay (match_id, seq),
  KEY idx_balls_loop_innings_over (match_id, loop_id, innings, over_number),
  KEY idx_balls_loop_batter (match_id, loop_id, batter_name),
  KEY idx_balls_loop_bowler (match_id, loop_id, bowler_name),
  CONSTRAINT fk_balls_match FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE,
  CONSTRAINT fk_balls_loop FOREIGN KEY (loop_id) REFERENCES match_loops(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS predictions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  match_id VARCHAR(64) NOT NULL,
  loop_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  innings TINYINT UNSIGNED NOT NULL,
  over_number INT UNSIGNED NOT NULL,
  bucket ENUM('0-5', '6-10', '11+') NOT NULL,
  actual_runs INT UNSIGNED NULL,
  actual_bucket ENUM('0-5', '6-10', '11+') NULL,
  points_awarded TINYINT UNSIGNED NULL,
  scored_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_pred_fan_over (match_id, loop_id, user_id, innings, over_number),
  KEY idx_pred_score_lookup (match_id, loop_id, innings, over_number, scored_at),
  KEY idx_pred_leaderboard (match_id, user_id, points_awarded),
  CONSTRAINT fk_predictions_match FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE,
  CONSTRAINT fk_predictions_loop FOREIGN KEY (loop_id) REFERENCES match_loops(id) ON DELETE CASCADE,
  CONSTRAINT fk_predictions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS chat_messages (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  match_id VARCHAR(64) NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  user_name VARCHAR(100) NOT NULL,
  user_role ENUM('fan', 'admin') NOT NULL DEFAULT 'fan',
  text VARCHAR(500) NOT NULL,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_chat_match_time (match_id, created_at),
  CONSTRAINT fk_chat_match FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE,
  CONSTRAINT fk_chat_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NULL,
  match_id VARCHAR(64) NOT NULL,
  endpoint VARCHAR(512) NOT NULL,
  p256dh VARCHAR(255) NOT NULL,
  auth VARCHAR(255) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_push_endpoint (endpoint),
  KEY idx_push_match (match_id),
  CONSTRAINT fk_push_match FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE,
  CONSTRAINT fk_push_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
