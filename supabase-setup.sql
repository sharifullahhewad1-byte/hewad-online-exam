-- =========================================
-- HEWAD ONLINE EXAM
-- SUPABASE STUDENT EXAM FUNCTIONS
-- Creator: Sharifullah Hewad
-- =========================================


-- 1. ADD REQUIRED ATTEMPT COLUMNS
ALTER TABLE public.attempts
ADD COLUMN IF NOT EXISTS institution_name TEXT,
ADD COLUMN IF NOT EXISTS faculty TEXT,
ADD COLUMN IF NOT EXISTS semester TEXT,
ADD COLUMN IF NOT EXISTS started_at TIMESTAMPTZ DEFAULT NOW(),
ADD COLUMN IF NOT EXISTS submitted_at TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS result_status TEXT;


-- 2. ADD REQUIRED RESPONSE COLUMNS
ALTER TABLE public.responses
ADD COLUMN IF NOT EXISTS selected_option TEXT,
ADD COLUMN IF NOT EXISTS is_correct BOOLEAN DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS marks_awarded NUMERIC DEFAULT 0;


-- 3. STUDENT START EXAM
CREATE OR REPLACE FUNCTION public.student_start_exam(
    p_access_code TEXT,
    p_student_name TEXT,
    p_father_name TEXT,
    p_institution_name TEXT,
    p_faculty TEXT,
    p_semester TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_exam RECORD;
    v_attempt_id UUID;
    v_questions JSONB;
BEGIN

    -- Validate student information
    IF NULLIF(TRIM(p_student_name), '') IS NULL THEN
        RAISE EXCEPTION 'Student name is required';
    END IF;

    IF NULLIF(TRIM(p_father_name), '') IS NULL THEN
        RAISE EXCEPTION 'Father name is required';
    END IF;

    -- Find published exam
    SELECT *
    INTO v_exam
    FROM public.exams
    WHERE access_code = TRIM(p_access_code)
      AND status = 'published'
    LIMIT 1;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Invalid access code or exam unavailable';
    END IF;

    -- Check exam schedule
    IF v_exam.start_at IS NOT NULL
       AND NOW() < v_exam.start_at THEN
        RAISE EXCEPTION 'Exam has not started yet';
    END IF;

    IF v_exam.end_at IS NOT NULL
       AND NOW() > v_exam.end_at THEN
        RAISE EXCEPTION 'Exam has ended';
    END IF;

    -- Create attempt
    INSERT INTO public.attempts (
        exam_id,
        student_name,
        father_name,
        institution_name,
        faculty,
        semester,
        status,
        started_at
    )
    VALUES (
        v_exam.id,
        TRIM(p_student_name),
        TRIM(p_father_name),
        TRIM(p_institution_name),
        TRIM(p_faculty),
        TRIM(p_semester),
        'in_progress',
        NOW()
    )
    RETURNING id INTO v_attempt_id;

    -- Get questions without correct answers
    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'id', q.id,
                'question_text', q.question_text,
                'option_a', q.option_a,
                'option_b', q.option_b,
                'option_c', q.option_c,
                'option_d', q.option_d,
                'marks', q.marks
            )
            ORDER BY q.question_order
        ),
        '[]'::jsonb
    )
    INTO v_questions
    FROM public.questions q
    WHERE q.exam_id = v_exam.id;

    RETURN jsonb_build_object(
        'attempt_id', v_attempt_id,
        'exam', jsonb_build_object(
            'id', v_exam.id,
            'title', v_exam.title,
            'seconds_per_question', v_exam.seconds_per_question,
            'duration_minutes', v_exam.duration_minutes,
            'pass_percentage', v_exam.pass_percentage
        ),
        'questions', v_questions
    );

END;
$$;


-- 4. STUDENT SUBMIT EXAM
CREATE OR REPLACE FUNCTION public.student_submit_exam(
    p_attempt_id UUID,
    p_responses JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_attempt RECORD;
    v_response JSONB;
    v_question RECORD;
    v_selected TEXT;
    v_correct BOOLEAN;
    v_marks NUMERIC;
    v_total_score NUMERIC := 0;
    v_total_marks NUMERIC := 0;
    v_percentage NUMERIC := 0;
    v_result TEXT;
BEGIN

    -- Lock attempt
    SELECT *
    INTO v_attempt
    FROM public.attempts
    WHERE id = p_attempt_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Exam attempt not found';
    END IF;

    IF v_attempt.status <> 'in_progress' THEN
        RAISE EXCEPTION 'This exam has already been submitted';
    END IF;

    IF jsonb_typeof(p_responses) <> 'array' THEN
        RAISE EXCEPTION 'Invalid answers format';
    END IF;

    -- Process submitted answers
    FOR v_response IN
        SELECT value
        FROM jsonb_array_elements(p_responses)
    LOOP

        v_selected := UPPER(
            COALESCE(v_response->>'selected_option', '')
        );

        SELECT
            q.id,
            q.marks,
            k.correct_option
        INTO v_question
        FROM public.questions q
        JOIN public.question_keys k
          ON k.question_id = q.id
        WHERE q.id = (v_response->>'question_id')::UUID
          AND q.exam_id = v_attempt.exam_id;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Invalid question in submitted answers';
        END IF;

        v_marks := COALESCE(v_question.marks, 1);

        v_total_marks := v_total_marks + v_marks;

        v_correct := (
            v_selected = UPPER(v_question.correct_option)
        );

        IF v_correct THEN
            v_total_score := v_total_score + v_marks;
        END IF;

        INSERT INTO public.responses (
            attempt_id,
            question_id,
            selected_option,
            is_correct,
            marks_awarded
        )
        VALUES (
            p_attempt_id,
            v_question.id,
            NULLIF(v_selected, ''),
            v_correct,
            CASE WHEN v_correct THEN v_marks ELSE 0 END
        );

    END LOOP;

    -- Calculate percentage
    IF v_total_marks > 0 THEN
        v_percentage :=
            (v_total_score / v_total_marks) * 100;
    END IF;

    -- Determine pass/fail
    IF v_percentage >= (
        SELECT pass_percentage
        FROM public.exams
        WHERE id = v_attempt.exam_id
    ) THEN
        v_result := 'passed';
    ELSE
        v_result := 'failed';
    END IF;

    -- Save result
    UPDATE public.attempts
    SET
        score = v_total_score,
        result_status = v_result,
        status = 'submitted',
        submitted_at = NOW()
    WHERE id = p_attempt_id;

    RETURN jsonb_build_object(
        'attempt_id', p_attempt_id,
        'score', v_total_score,
        'total_marks', v_total_marks,
        'percentage', ROUND(v_percentage, 2),
        'result_status', v_result
    );

END;
$$;


-- 5. FUNCTION PERMISSIONS
GRANT EXECUTE ON FUNCTION public.student_start_exam(
    TEXT, TEXT, TEXT, TEXT, TEXT, TEXT
) TO anon, authenticated;

GRANT EXECUTE ON FUNCTION public.student_submit_exam(
    UUID, JSONB
) TO anon, authenticated;


-- 6. REFRESH API SCHEMA
NOTIFY pgrst, 'reload schema';


-- =========================================
-- SETUP FINISHED
-- HEWAD ONLINE EXAM
-- =========================================