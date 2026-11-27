-- Up Migration
CREATE TABLE users (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email         VARCHAR(254) NOT NULL,
  display_name  VARCHAR(50)  NOT NULL CHECK (char_length(btrim(display_name)) BETWEEN 2 AND 50),
  password_hash TEXT         NOT NULL,
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX uq_users_email_lower ON users (lower(email));

CREATE TABLE projects (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name       VARCHAR(80) NOT NULL CHECK (char_length(btrim(name)) BETWEEN 3 AND 80),
  owner_id   BIGINT      NOT NULL REFERENCES users (id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE project_members (
  project_id BIGINT      NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
  user_id    BIGINT      NOT NULL REFERENCES users (id)    ON DELETE CASCADE,
  role       VARCHAR(10) NOT NULL CHECK (role IN ('owner', 'member')),
  joined_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, user_id)
);
CREATE INDEX idx_members_user ON project_members (user_id);

CREATE TABLE tasks (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  project_id  BIGINT       NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
  title       VARCHAR(100) NOT NULL CHECK (char_length(btrim(title)) >= 3),
  done        BOOLEAN      NOT NULL DEFAULT FALSE,
  created_by  BIGINT       NOT NULL REFERENCES users (id),
  assignee_id BIGINT,
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
  -- l'assigné doit être membre du projet ; s'il est retiré, seule assignee_id passe à NULL
  FOREIGN KEY (project_id, assignee_id)
    REFERENCES project_members (project_id, user_id) ON DELETE SET NULL (assignee_id)
);
CREATE INDEX idx_tasks_project_created ON tasks (project_id, created_at DESC);

-- Down Migration
DROP TABLE tasks;
DROP TABLE project_members;
DROP TABLE projects;
DROP TABLE users;
