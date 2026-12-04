CREATE TABLE studytrack.quizzes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES studytrack.users (id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
  notes text NOT NULL CHECK (char_length(btrim(notes)) BETWEEN 1 AND 12000),
  difficulty text NOT NULL CHECK (difficulty IN ('easy', 'medium', 'hard')),
  question_count smallint NOT NULL CHECK (question_count IN (5, 10)),
  questions jsonb NOT NULL CHECK (
    CASE WHEN jsonb_typeof(questions) = 'array'
      THEN jsonb_array_length(questions) = question_count
      ELSE false
    END
  ),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX quizzes_user_created_idx ON studytrack.quizzes (user_id, created_at DESC, id DESC);
