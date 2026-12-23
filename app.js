/* =========================================
   HEWAD ONLINE EXAM
   Complete Main Application
   Creator: Sharifullah Hewad
========================================= */

const SUPABASE_URL =
"https://emwhlyjqnwjuzwaehiem.supabase.co";

const SUPABASE_KEY =
"sb_publishable_F_mK7r7VxC4NKQiQKwilqw_LaEMDkmX";

let db = null;

let currentUser = null;
let currentInstitution = null;
let currentExam = null;

let examQuestions = [];
let currentQuestionIndex = 0;
let selectedAnswers = {};

let questionTimer = null;
let secondsLeft = 20;

let currentAttemptId = null;
let currentStudent = null;

let authListenerReady = false;


/* =========================================
   INITIALIZATION
========================================= */

document.addEventListener("DOMContentLoaded", async () => {

    if (!window.supabase) {
        alert("Supabase library failed to load. Check internet connection.");
        return;
    }

    db = window.supabase.createClient(
        SUPABASE_URL,
        SUPABASE_KEY
    );

    bindForms();

    try {

        const { data, error } = await db.auth.getSession();

        if (error) throw error;

        if (data.session) {

            currentUser = data.session.user;

            await loadInstitution();

        }

        if (!authListenerReady) {

            authListenerReady = true;

            db.auth.onAuthStateChange((event, session) => {

                setTimeout(async () => {

                    if (session) {

                        currentUser = session.user;

                        if (
                            event === "SIGNED_IN" ||
                            event === "INITIAL_SESSION" ||
                            event === "TOKEN_REFRESHED"
                        ) {
                            await loadInstitution();
                        }

                    } else {

                        currentUser = null;
                        currentInstitution = null;

                        const logoutBtn = $("logoutBtn");

                        if (logoutBtn) {
                            logoutBtn.classList.add("hidden");
                        }

                    }

                }, 0);

            });

        }

    } catch (error) {

        console.error("Initialization error:", error);

        notify(error.message);

    }

});


/* =========================================
   GLOBAL HELPERS
========================================= */

function $(id) {
    return document.getElementById(id);
}


function notify(message) {
    alert(message);
}


function showMessage(id, message, error = false) {

    const el = $(id);

    if (!el) return;

    el.textContent = message;

    el.style.color = error ? "#ef5350" : "#12c6b2";

}


function handleError(error, target = "authMessage") {

    console.error(error);

    showMessage(
        target,
        error?.message || "An unexpected error occurred.",
        true
    );

}


/* =========================================
   PAGE NAVIGATION
========================================= */

function showPage(pageId) {

    const pages = document.querySelectorAll(".page");

    pages.forEach(page => {
        page.classList.add("hidden");
    });

    const target = $(pageId);

    if (target) {

        target.classList.remove("hidden");

        window.scrollTo(0, 0);

    } else {

        console.error("Page not found:", pageId);

    }

}

window.showPage = showPage;


/* =========================================
   AUTH TABS
========================================= */

function authTab(type) {

    const loginForm = $("loginForm");
    const signupForm = $("signupForm");

    const loginTab = $("loginTab");
    const signupTab = $("signupTab");

    if (type === "login") {

        loginForm.classList.remove("hidden");
        signupForm.classList.add("hidden");

        loginTab.classList.add("active");
        signupTab.classList.remove("active");

    } else {

        signupForm.classList.remove("hidden");
        loginForm.classList.add("hidden");

        signupTab.classList.add("active");
        loginTab.classList.remove("active");

    }

}

window.authTab = authTab;


/* =========================================
   FORM EVENTS
========================================= */

function bindForms() {

    $("loginForm").addEventListener("submit", login);

    $("signupForm").addEventListener("submit", signup);

    $("examForm").addEventListener("submit", createExam);

    $("questionForm").addEventListener("submit", addQuestion);

    $("studentStartForm").addEventListener(
        "submit",
        startStudentExam
    );

}


/* =========================================
   CREATE INSTITUTION PROFILE
========================================= */

async function createInstitutionProfile() {

    if (!currentUser) {
        throw new Error("Please login first.");
    }

    const name = $("institutionName").value.trim();

    const email = $("institutionEmail").value.trim();

    const country = $("institutionCountry").value.trim();

    const city = $("institutionCity").value.trim();

    if (!name || !email) {

        throw new Error(
            "Institution name and email are required."
        );

    }

    const { data, error } = await db.rpc(
        "hewad_create_institution",
        {
            p_institution_name: name,
            p_institution_email: email,
            p_institution_country: country,
            p_institution_city: city
        }
    );

    if (error) throw error;

    return data;

}


/* =========================================
   INSTITUTION REGISTRATION
========================================= */

async function signup(event) {

    event.preventDefault();

    if (!db) return;

    const name = $("institutionName").value.trim();

    const email = $("institutionEmail").value.trim();

    const country = $("institutionCountry").value.trim();

    const city = $("institutionCity").value.trim();

    const password = $("signupPassword").value;

    showMessage("authMessage", "Processing registration...");

    try {

        // Check existing login session
        const { data: sessionData, error: sessionError } =
            await db.auth.getSession();

        if (sessionError) throw sessionError;

        // CASE 1: User already logged in
        // Only create the missing institution profile

        if (sessionData.session) {

            currentUser = sessionData.session.user;

            await createInstitutionProfile();

            await loadInstitution();

            notify("Institution profile created successfully.");

            return;

        }

        // CASE 2: New user registration

        if (!password || password.length < 6) {

            throw new Error(
                "Password must contain at least 6 characters."
            );

        }

        const { data, error } = await db.auth.signUp({

            email: email,

            password: password

        });

        if (error) throw error;

        // Email confirmation enabled
        if (!data.session) {

            showMessage(
                "authMessage",
                "Account created. Please login after email confirmation."
            );

            authTab("login");

            $("loginEmail").value = email;

            return;

        }

        // Session available
        currentUser = data.user;

        await createInstitutionProfile();

        await loadInstitution();

        notify("Registration completed successfully.");

    } catch (error) {

        handleError(error);

    }

}


/* =========================================
   INSTITUTION LOGIN
========================================= */

async function login(event) {

    event.preventDefault();

    if (!db) return;

    const email = $("loginEmail").value.trim();

    const password = $("loginPassword").value;

    showMessage("authMessage", "Signing in...");

    try {

        const { data, error } = await db.auth.signInWithPassword({

            email: email,

            password: password

        });

        if (error) throw error;

        currentUser = data.user;

        showMessage(
            "authMessage",
            "Login successful. Loading dashboard..."
        );

        await loadInstitution();

    } catch (error) {

        handleError(error);

    }

}


/* =========================================
   LOAD INSTITUTION
========================================= */

async function loadInstitution() {

    if (!currentUser || !db) return false;

    try {

        const { data, error } = await db

            .from("hewad_institutions")

            .select("*")

            .eq("owner_id", currentUser.id)

            .maybeSingle();

        if (error) throw error;

        currentInstitution = data;

        $("logoutBtn").classList.remove("hidden");

        // User exists but institution profile missing
        if (!currentInstitution) {

            showPage("institutionPage");

            authTab("signup");

            // Fill existing account information
            $("institutionEmail").value =
                currentUser.email || "";

            $("signupPassword").required = false;

            $("signupPassword").value = "";

            $("signupPassword").placeholder =
                "Not required for existing account";

            showMessage(
                "authMessage",
                "Your account is active. Complete your institution information below."
            );

            return false;

        }

        // Profile exists
        $("signupPassword").required = true;

        $("dashboardInstitution").textContent =
            currentInstitution.institution_name;

        await loadExams();

        await loadDashboardStats();

        showPage("dashboardPage");

        return true;

    } catch (error) {

        console.error("Institution loading error:", error);

        notify(
            "Could not load institution: " + error.message
        );

        return false;

    }

}


/* =========================================
   LOGOUT
========================================= */

async function logout() {

    if (!db) return;

    const { error } = await db.auth.signOut();

    if (error) {

        notify(error.message);

        return;

    }

    currentUser = null;

    currentInstitution = null;

    currentExam = null;

    $("logoutBtn").classList.add("hidden");

    showPage("homePage");

    notify("You have logged out successfully.");

}

window.logout = logout;


/* =========================================
   CREATE EXAM
========================================= */

async function createExam(event) {

    event.preventDefault();

    if (!currentInstitution) {

        notify("Please login first.");

        return;

    }

    const title = $("examTitle").value.trim();

    const subject = $("examSubject").value.trim();

    const description = $("examDescription").value.trim();

    const seconds = Number($("examSeconds").value);

    const pass = Number($("examPass").value);

    const accessCode = $("examAccessCode").value.trim();

    const startValue = $("examStart").value;

    const endValue = $("examEnd").value;

    if (!accessCode) {

        notify("Please enter an access code.");

        return;

    }

    if (seconds < 5 || pass < 1 || pass > 100) {

        notify("Please check exam settings.");

        return;

    }

    if (
        startValue &&
        endValue &&
        new Date(endValue) <= new Date(startValue)
    ) {

        notify("End time must be after start time.");

        return;

    }

    try {

        const { data, error } = await db

            .from("hewad_exams")

            .insert({

                institution_id: currentInstitution.id,

                title,

                subject,

                description,

                seconds_per_question: seconds,

                pass_percentage: pass,

                access_code: accessCode,

                start_at: startValue
                    ? new Date(startValue).toISOString()
                    : null,

                end_at: endValue
                    ? new Date(endValue).toISOString()
                    : null,

                status: "draft"

            })

            .select()

            .single();

        if (error) throw error;

        currentExam = data;

        $("examForm").reset();

        $("examSeconds").value = 20;

        $("examPass").value = 60;

        await loadExams();

        await loadDashboardStats();

        await loadQuestionList();

        $("questionExamTitle").textContent = data.title;

        showPage("questionPage");

        notify("Exam created. Now add questions.");

    } catch (error) {

        notify(error.message);

    }

}


/* =========================================
   LOAD EXAMS
========================================= */

async function loadExams() {

    if (!currentInstitution || !db) return;

    const container = $("examList");

    container.innerHTML = "<p>Loading examinations...</p>";

    try {

        const { data, error } = await db

            .from("hewad_exams")

            .select("*")

            .eq("institution_id", currentInstitution.id)

            .order("created_at", { ascending: false });

        if (error) throw error;

        if (!data || !data.length) {

            container.innerHTML =
                "<p>No examinations created yet.</p>";

            return;

        }

        container.innerHTML = "";

        data.forEach(exam => {

            const item = document.createElement("div");

            item.className = "exam-item";

            const details = document.createElement("div");

            const title = document.createElement("h4");

            title.textContent = exam.title;

            const info = document.createElement("p");

            info.textContent =
                `${exam.subject || "General"} | Code: ${exam.access_code} | Status: ${exam.status}`;

            details.append(title, info);

            const actions = document.createElement("div");

            const manage = document.createElement("button");

            manage.className = "btn btn-primary";

            manage.textContent = "Questions";

            manage.onclick = async () => {

                currentExam = exam;

                $("questionExamTitle").textContent = exam.title;

                await loadQuestionList();

                showPage("questionPage");

            };

            const results = document.createElement("button");

            results.className = "btn btn-outline";

            results.textContent = "Results";

            results.onclick = async () => {

                currentExam = exam;

                await loadResults();

                showPage("resultsPage");

            };

            actions.append(manage, results);

            item.append(details, actions);

            container.appendChild(item);

        });

    } catch (error) {

        container.innerHTML =
            `<p>${escapeHTML(error.message)}</p>`;

    }

}

window.loadExams = loadExams;


/* =========================================
   DASHBOARD STATISTICS
========================================= */

async function loadDashboardStats() {

    if (!currentInstitution || !db) return;

    try {

        const { data: exams, error: examError } = await db

            .from("hewad_exams")

            .select("id,status")

            .eq("institution_id", currentInstitution.id);

        if (examError) throw examError;

        const examIds = exams.map(e => e.id);

        $("totalExams").textContent = exams.length;

        $("publishedExams").textContent =
            exams.filter(e => e.status === "published").length;

        if (!examIds.length) {

            $("totalStudents").textContent = 0;

            $("totalAttempts").textContent = 0;

            return;

        }

        const { data: attempts, error: attemptError } = await db

            .from("hewad_attempts")

            .select("student_name")

            .in("exam_id", examIds);

        if (attemptError) throw attemptError;

        $("totalAttempts").textContent = attempts.length;

        $("totalStudents").textContent =
            new Set(attempts.map(a => a.student_name)).size;

    } catch (error) {

        console.error(error);

    }

}


/* =========================================
   ADD QUESTION
========================================= */

async function addQuestion(event) {

    event.preventDefault();

    if (!currentExam) {

        notify("Select an examination first.");

        return;

    }

    const question = {

        exam_id: currentExam.id,

        question_text: $("questionText").value.trim(),

        option_a: $("optionA").value.trim(),

        option_b: $("optionB").value.trim(),

        option_c: $("optionC").value.trim(),

        option_d: $("optionD").value.trim(),

        correct_option: $("correctOption").value,

        marks: Number($("questionMarks").value),

        question_order: 1

    };

    try {

        const { data: existing, error: countError } = await db

            .from("hewad_questions")

            .select("id")

            .eq("exam_id", currentExam.id);

        if (countError) throw countError;

        question.question_order = existing.length + 1;

        const { error } = await db

            .from("hewad_questions")

            .insert(question);

        if (error) throw error;

        $("questionForm").reset();

        $("questionMarks").value = 1;

        await loadQuestionList();

        notify("Question added successfully.");

    } catch (error) {

        notify(error.message);

    }

}


/* =========================================
   LOAD QUESTION LIST
========================================= */

async function loadQuestionList() {

    if (!currentExam) return;

    const list = $("questionList");

    list.innerHTML = "<p>Loading questions...</p>";

    try {

        const { data, error } = await db

            .from("hewad_questions")

            .select("*")

            .eq("exam_id", currentExam.id)

            .order("question_order");

        if (error) throw error;

        if (!data.length) {

            list.innerHTML = "<p>No questions added yet.</p>";

            return;

        }

        list.innerHTML = "";

        data.forEach((question, index) => {

            const item = document.createElement("div");

            item.className = "question-item";

            const title = document.createElement("strong");

            title.textContent =
                `${index + 1}. ${question.question_text}`;

            const details = document.createElement("p");

            details.textContent =
                `A: ${question.option_a} | B: ${question.option_b} | C: ${question.option_c} | D: ${question.option_d} | Correct: ${question.correct_option}`;

            const remove = document.createElement("button");

            remove.className = "btn btn-danger";

            remove.textContent = "Delete";

            remove.onclick = async () => {

                if (!confirm("Delete this question?")) return;

                const { error } = await db

                    .from("hewad_questions")

                    .delete()

                    .eq("id", question.id);

                if (error) {

                    notify(error.message);

                    return;

                }

                await loadQuestionList();

            };

            item.append(title, details, remove);

            list.appendChild(item);

        });

    } catch (error) {

        list.innerHTML =
            `<p>${escapeHTML(error.message)}</p>`;

    }

}


/* =========================================
   PUBLISH EXAM
========================================= */

async function publishExam() {

    if (!currentExam) {

        notify("Select an exam first.");

        return;

    }

    try {

        const { count, error: countError } = await db

            .from("hewad_questions")

            .select("*", {
                count: "exact",
                head: true
            })

            .eq("exam_id", currentExam.id);

        if (countError) throw countError;

        if (!count) {

            notify("Add at least one question before publishing.");

            return;

        }

        const { data, error } = await db

            .from("hewad_exams")

            .update({
                status: "published"
            })

            .eq("id", currentExam.id)

            .select()

            .single();

        if (error) throw error;

        currentExam = data;

        await loadExams();

        await loadDashboardStats();

        notify("Exam published successfully.");

        showPage("dashboardPage");

    } catch (error) {

        notify(error.message);

    }

}

window.publishExam = publishExam;


/* =========================================
   CLOSE EXAM
========================================= */

async function closeExam() {

    if (!currentExam) {

        notify("Select an exam first.");

        return;

    }

    if (!confirm("Are you sure you want to close this exam?")) {

        return;

    }

    try {

        const { data, error } = await db

            .from("hewad_exams")

            .update({
                status: "closed"
            })

            .eq("id", currentExam.id)

            .select()

            .single();

        if (error) throw error;

        currentExam = data;

        await loadExams();

        await loadDashboardStats();

        showPage("dashboardPage");

        notify("Exam closed.");

    } catch (error) {

        notify(error.message);

    }

}

window.closeExam = closeExam;


/* =========================================
   STUDENT START EXAM
========================================= */

async function startStudentExam(event) {

    event.preventDefault();

    const accessCode = $("studentAccessCode").value.trim();

    currentStudent = {

        name: $("studentName").value.trim(),

        father: $("studentFather").value.trim(),

        institution: $("studentInstitution").value.trim(),

        faculty: $("studentFaculty").value.trim(),

        semester: $("studentSemester").value.trim()

    };

    showMessage(
        "studentMessage",
        "Checking examination..."
    );

    try {

        const { data, error } = await db.rpc(

            "hewad_student_start_exam",

            {

                p_access_code: accessCode,

                p_student_name: currentStudent.name,

                p_father_name: currentStudent.father,

                p_institution_name: currentStudent.institution,

                p_faculty: currentStudent.faculty,

                p_semester: currentStudent.semester

            }

        );

        if (error) throw error;

        currentAttemptId = data.attempt_id;

        currentExam = data.exam;

        examQuestions = data.questions || [];

        if (!examQuestions.length) {

            throw new Error("No questions found.");

        }

        currentQuestionIndex = 0;

        selectedAnswers = {};

        $("runningExamTitle").textContent =
            currentExam.title;

        showPage("examPage");

        displayQuestion();

    } catch (error) {

        showMessage(
            "studentMessage",
            error.message,
            true
        );

    }

}


/* =========================================
   DISPLAY QUESTION
========================================= */

function displayQuestion() {

    clearInterval(questionTimer);

    if (currentQuestionIndex >= examQuestions.length) {

        submitStudentExam();

        return;

    }

    const question = examQuestions[currentQuestionIndex];

    $("questionCounter").textContent =
        `Question ${currentQuestionIndex + 1} of ${examQuestions.length}`;

    $("questionMarksDisplay").textContent =
        `${question.marks} Marks`;

    $("runningQuestion").textContent =
        question.question_text;

    $("progressBar").style.width =
        `${((currentQuestionIndex + 1) / examQuestions.length) * 100}%`;

    const options = [

        ["A", question.option_a],

        ["B", question.option_b],

        ["C", question.option_c],

        ["D", question.option_d]

    ];

    const container = $("runningOptions");

    container.innerHTML = "";

    options.forEach(([key, value]) => {

        const label = document.createElement("label");

        label.className = "option";

        const input = document.createElement("input");

        input.type = "radio";

        input.name = "examAnswer";

        input.value = key;

        if (selectedAnswers[question.id] === key) {

            input.checked = true;

            label.classList.add("selected");

        }

        input.addEventListener("change", () => {

            selectedAnswers[question.id] = key;

            container.querySelectorAll(".option").forEach(item => {

                item.classList.remove("selected");

            });

            label.classList.add("selected");

        });

        const span = document.createElement("span");

        span.textContent = `${key}. ${value}`;

        label.append(input, span);

        container.appendChild(label);

    });

    secondsLeft =
        Number(currentExam.seconds_per_question) || 20;

    updateTimer();

    questionTimer = setInterval(() => {

        secondsLeft--;

        updateTimer();

        if (secondsLeft <= 0) {

            clearInterval(questionTimer);

            nextQuestion();

        }

    }, 1000);

}


/* =========================================
   TIMER
========================================= */

function updateTimer() {

    $("timer").textContent = secondsLeft;

    $("timer").style.color =
        secondsLeft <= 5 ? "#ef5350" : "#12c6b2";

}


/* =========================================
   NEXT QUESTION
========================================= */

function nextQuestion() {

    clearInterval(questionTimer);

    currentQuestionIndex++;

    displayQuestion();

}

window.nextQuestion = nextQuestion;


/* =========================================
   SUBMIT STUDENT EXAM
========================================= */

async function submitStudentExam() {

    clearInterval(questionTimer);

    const responses = examQuestions.map(question => ({

        question_id: question.id,

        selected_option:
            selectedAnswers[question.id] || ""

    }));

    try {

        const { data, error } = await db.rpc(

            "hewad_student_submit_exam",

            {

                p_attempt_id: currentAttemptId,

                p_responses: responses

            }

        );

        if (error) throw error;

        $("resultStudent").textContent =
            currentStudent.name;

        $("resultScore").textContent =
            `${data.score} / ${data.total_marks}`;

        $("resultStatus").textContent =
            data.result_status;

        $("resultStatus").className =
            "result-status " +
            (data.result_status === "FAILED" ? "failed" : "");

        $("resultDetails").innerHTML = `

            <p>Father Name: ${escapeHTML(currentStudent.father)}</p>

            <p>Institution: ${escapeHTML(currentStudent.institution)}</p>

            <p>Faculty: ${escapeHTML(currentStudent.faculty)}</p>

            <p>Semester: ${escapeHTML(currentStudent.semester)}</p>

            <p>Percentage: ${Number(data.percentage).toFixed(2)}%</p>

        `;

        showPage("resultPage");

        currentAttemptId = null;

    } catch (error) {

        notify("Submission failed: " + error.message);

    }

}


/* =========================================
   LOAD RESULTS
========================================= */

async function loadResults() {

    if (!currentExam) return;

    const container = $("resultsList");

    container.innerHTML = "<p>Loading results...</p>";

    try {

        const { data, error } = await db

            .from("hewad_attempts")

            .select("*")

            .eq("exam_id", currentExam.id)

            .order("score", { ascending: false });

        if (error) throw error;

        if (!data.length) {

            container.innerHTML =
                "<p>No student attempts yet.</p>";

            return;

        }

        container.innerHTML = "";

        data.forEach((result, index) => {

            const item = document.createElement("div");

            item.className = "result-item";

            const name = document.createElement("strong");

            name.textContent =
                `${index + 1}. ${result.student_name}`;

            const details = document.createElement("p");

            details.textContent =
                `Father: ${result.father_name} | Score: ${result.score}/${result.total_marks} | Result: ${result.result_status || result.status}`;

            item.append(name, details);

            container.appendChild(item);

        });

    } catch (error) {

        container.innerHTML =
            `<p>${escapeHTML(error.message)}</p>`;

    }

}


/* =========================================
   EXPORT RESULTS CSV
========================================= */

async function exportResults() {

    if (!currentExam) {

        notify("Select an examination first.");

        return;

    }

    try {

        const { data, error } = await db

            .from("hewad_attempts")

            .select("*")

            .eq("exam_id", currentExam.id)

            .order("score", { ascending: false });

        if (error) throw error;

        if (!data.length) {

            notify("No results available.");

            return;

        }

        const headers = [

            "Rank",

            "Student Name",

            "Father Name",

            "Institution",

            "Faculty",

            "Semester",

            "Score",

            "Total Marks",

            "Result",

            "Submitted At"

        ];

        const rows = data.map((item, index) => [

            index + 1,

            item.student_name,

            item.father_name,

            item.institution_name,

            item.faculty,

            item.semester,

            item.score,

            item.total_marks,

            item.result_status,

            item.submitted_at

        ]);

        const csv = [

            headers,

            ...rows

        ].map(row =>

            row.map(value =>

                `"${String(value ?? "").replace(/"/g, '""')}"`

            ).join(",")

        ).join("\n");

        const blob = new Blob(

            ["\uFEFF" + csv],

            {
                type: "text/csv;charset=utf-8;"
            }

        );

        const url = URL.createObjectURL(blob);

        const link = document.createElement("a");

        link.href = url;

        link.download = "HEWAD-Exam-Results.csv";

        document.body.appendChild(link);

        link.click();

        link.remove();

        URL.revokeObjectURL(url);

    } catch (error) {

        notify(error.message);

    }

}

window.exportResults = exportResults;


/* =========================================
   HTML ESCAPE
========================================= */

function escapeHTML(value) {

    return String(value ?? "").replace(/[&<>"']/g, char => ({

        "&": "&amp;",

        "<": "&lt;",

        ">": "&gt;",

        '"': "&quot;",

        "'": "&#039;"

    })[char]);

}


/* =========================================
   END OF APPLICATION
========================================= */
