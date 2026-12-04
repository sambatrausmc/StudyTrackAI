CREATE TABLE studytrack.attempts (
  quiz_id uuid NOT NULL REFERENCES studytrack.quizzes (id) ON DELETE CASCADE,
  id uuid NOT NULL,
  answers jsonb NOT NULL CHECK (
    CASE WHEN jsonb_typeof(answers) = 'array'
      THEN jsonb_array_length(answers) = question_count
      ELSE false
    END
  ),
  question_count smallint NOT NULL CHECK (question_count IN (5, 10)),
  correct_count smallint NOT NULL CHECK (correct_count BETWEEN 0 AND question_count),
  completed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (quiz_id, id)
);
