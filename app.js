/* =========================================
   HEWAD ONLINE EXAM
   Main JavaScript
   Creator: Sharifullah Hewad
========================================= */

// 1. SUPABASE SETTINGS
const SUPABASE_URL = "https://emwhlyjqnwjuzwaehiem.supabase.co";

const SUPABASE_PUBLISHABLE_KEY =
"sb_publishable_F_mK7r7VxC4NKQiQKwilqw_LaEMDkmX";

let db = null;
let currentUser = null;
let currentInstitution = null;
let currentExam = null;
let currentAttempt = null;
let examQuestions = [];
let questionIndex = 0;
let examAnswers = {};
let questionTimer = null;
let secondsLeft = 20;
let currentQuestionSeconds = 20;


// 2. INITIALIZE
document.addEventListener("DOMContentLoaded", async () => {

    if (!window.supabase) {
        alert("Supabase library failed to load. Check your internet connection.");
        return;
    }

    db = window.supabase.createClient(
        SUPABASE_URL,
        SUPABASE_PUBLISHABLE_KEY
    );

    const { data } = await db.auth.getSession();

    if (data.session) {
        currentUser = data.session.user;
        await loadInstitution();
    }

    db.auth.onAuthStateChange(async (event, session) => {

        currentUser = session?.user || null;

        if (currentUser) {
            await loadInstitution();
        }

    });

});


// 3. GENERAL FUNCTIONS
function showPage(pageId) {

    document.querySelectorAll(".page").forEach(page => {
        page.classList.remove("active");
    });

    const page = document.getElementById(pageId);

    if (page) {
        page.classList.add("active");
    }

    window.scrollTo(0, 0);
}


function notify(message) {
    alert(message);
}


function safeText(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}


function generateAccessCode() {
    return "HEWAD-" + Math.random().toString(36)
        .substring(2, 8).toUpperCase();
}


// 4. AUTHENTICATION TABS
function authTab(tab) {

    const login = document.getElementById("loginForm");
    const signup = document.getElementById("signupForm");

    if (login) login.style.display = tab === "login" ? "block" : "none";
    if (signup) signup.style.display = tab === "signup" ? "block" : "none";

}


// 5. LOGIN
document.getElementById("loginForm")?.addEventListener("submit", async e => {

    e.preventDefault();

    const email = document.getElementById("loginEmail").value.trim();
    const password = document.getElementById("loginPassword").value;

    const { data, error } = await db.auth.signInWithPassword({
        email,
        password
    });

    if (error) {
        notify(error.message);
        return;
    }

    currentUser = data.user;

    await loadInstitution();

});


// 6. REGISTER INSTITUTION
document.getElementById("signupForm")?.addEventListener("submit", async e => {

    e.preventDefault();

    const name = document.getElementById("institutionName").value.trim();
    const email = document.getElementById("institutionEmail").value.trim();
    const country = document.getElementById("institutionCountry").value.trim();
    const city = document.getElementById("institutionCity").value.trim();
    const password = document.getElementById("signupPassword").value;

    if (password.length < 6) {
        notify("Password must contain at least 6 characters.");
        return;
    }

    const { data, error } = await db.auth.signUp({
        email,
        password
    });

    if (error) {
        notify(error.message);
        return;
    }

    if (!data.user) {
        notify("Registration could not be completed.");
        return;
    }

    if (!data.session) {
        notify("Please verify your email, then log in.");
        return;
    }

    currentUser = data.user;

    const { error: institutionError } = await db.rpc(
        "create_institution",
        {
            institution_name: name,
            institution_email: email,
            institution_country: country,
            institution_city: city
        }
    );

    if (institutionError) {
        notify("Account created, but institution setup failed: " +
            institutionError.message);
        return;
    }

    notify("Institution registered successfully!");

    await loadInstitution();

});


// 7. LOAD INSTITUTION
async function loadInstitution() {

    if (!currentUser) return;

    const { data, error } = await db
        .from("institution_members")
        .select(`
            institution_id,
            role,
            institutions (
                id,
                name,
                email,
                country,
                city
            )
        `)
        .eq("user_id", currentUser.id)
        .limit(1)
        .maybeSingle();

    if (error) {
        console.error(error);
        return;
    }

    if (!data || !data.institutions) {
        showPage("institutionPage");
        return;
    }

    currentInstitution = data.institutions;

    const institutionTitle = document.getElementById("dashboardInstitution");

    if (institutionTitle) {
        institutionTitle.textContent = currentInstitution.name;
    }

    showPage("dashboardPage");

    await loadExams();

}


// 8. LOGOUT
async function logout() {

    if (questionTimer) {
        clearInterval(questionTimer);
    }

    const { error } = await db.auth.signOut();

    if (error) {
        notify(error.message);
        return;
    }

    currentUser = null;
    currentInstitution = null;

    showPage("homePage");

}


// 9. LOAD EXAMS
async function loadExams() {

    if (!currentInstitution) return;

    const { data, error } = await db
        .from("exams")
        .select("*")
        .eq("institution_id", currentInstitution.id)
        .order("created_at", { ascending: false });

    if (error) {
        console.error(error);
        return;
    }

    const container = document.getElementById("examList");

    if (!container) return;

    container.innerHTML = "";

    if (!data || data.length === 0) {
        container.innerHTML = "<p>No exams created yet.</p>";
        return;
    }

    data.forEach(exam => {

        const card = document.createElement("div");
        card.className = "exam-card";

        card.innerHTML = `
            <h3>${safeText(exam.title)}</h3>
            <p>${safeText(exam.subject || "")}</p>
            <p>Status: ${safeText(exam.status)}</p>
            <p>Duration: ${safeText(exam.duration_minutes)} minutes</p>
            <p>Access code: <strong>${safeText(exam.access_code)}</strong></p>

            <button onclick="manageQuestions('${exam.id}')">
                Questions
            </button>

            <button onclick="publishExam('${exam.id}')">
                Publish
            </button>

            <button onclick="closeExam('${exam.id}')">
                Close
            </button>

            <button onclick="viewExamResults('${exam.id}')">
                Results
            </button>
        `;

        container.appendChild(card);

    });

}


// 10. CREATE EXAM
document.getElementById("examForm")?.addEventListener("submit", async e => {

    e.preventDefault();

    if (!currentInstitution) {
        notify("Institution not found.");
        return;
    }

    const title = document.getElementById("examTitle").value.trim();
    const subject = document.getElementById("examSubject").value.trim();
    const description = document.getElementById("examDescription").value.trim();

    const duration = Number(document.getElementById("examDuration").value);
    const seconds = Number(document.getElementById("questionSeconds").value);
    const pass = Number(document.getElementById("passPercentage").value);

    let accessCode = document.getElementById("accessCode").value.trim();

    if (!accessCode) {
        accessCode = generateAccessCode();
    }

    if (
        !title ||
        !duration ||
        !seconds ||
        pass < 0 ||
        pass > 100
    ) {
        notify("Please enter valid exam information.");
        return;
    }

    const { data, error } = await db
        .from("exams")
        .insert({
            institution_id: currentInstitution.id,
            title,
            subject,
            description,
            duration_minutes: duration,
            seconds_per_question: seconds,
            pass_percentage: pass,
            access_code: accessCode,
            status: "draft"
        })
        .select()
        .single();

    if (error) {
        notify(error.message);
        return;
    }

    currentExam = data;

    notify("Exam created successfully. Access code: " + accessCode);

    e.target.reset();

    await loadExams();

    manageQuestions(data.id);

});


// 11. MANAGE QUESTIONS
async function manageQuestions(examId) {

    currentExam = { id: examId };

    showPage("questionsPage");

    await loadQuestions(examId);

}


async function loadQuestions(examId) {

    const { data, error } = await db
        .from("questions")
        .select("*")
        .eq("exam_id", examId)
        .order("question_order", { ascending: true });

    if (error) {
        notify(error.message);
        return;
    }

    const container = document.getElementById("questionList");

    if (!container) return;

    container.innerHTML = "";

    (data || []).forEach((q, index) => {

        const item = document.createElement("div");
        item.className = "question-card";

        item.innerHTML = `
            <p><strong>${index + 1}.</strong> ${safeText(q.question_text)}</p>
            <p>A. ${safeText(q.option_a)}</p>
            <p>B. ${safeText(q.option_b)}</p>
            <p>C. ${safeText(q.option_c)}</p>
            <p>D. ${safeText(q.option_d)}</p>
            <p>Marks: ${safeText(q.marks)}</p>
        `;

        container.appendChild(item);

    });

}


// 12. ADD QUESTION
document.getElementById("questionForm")?.addEventListener("submit", async e => {

    e.preventDefault();

    if (!currentExam?.id) {
        notify("Select an exam first.");
        return;
    }

    const questionText = document.getElementById("questionText").value.trim();
    const optionA = document.getElementById("optionA").value.trim();
    const optionB = document.getElementById("optionB").value.trim();
    const optionC = document.getElementById("optionC").value.trim();
    const optionD = document.getElementById("optionD").value.trim();
    const correct = document.getElementById("correctOption").value;
    const marks = Number(document.getElementById("questionMarks").value);

    if (!questionText || !optionA || !optionB || !optionC || !optionD) {
        notify("Please complete all question fields.");
        return;
    }

    const { count, error: countError } = await db
        .from("questions")
        .select("*", { count: "exact", head: true })
        .eq("exam_id", currentExam.id);

    if (countError) {
        notify(countError.message);
        return;
    }

    const { data: question, error } = await db
        .from("questions")
        .insert({
            exam_id: currentExam.id,
            question_text: questionText,
            option_a: optionA,
            option_b: optionB,
            option_c: optionC,
            option_d: optionD,
            marks: marks || 1,
            question_order: (count || 0) + 1
        })
        .select()
        .single();

    if (error) {
        notify(error.message);
        return;
    }

    const { error: keyError } = await db
        .from("question_keys")
        .insert({
            question_id: question.id,
            correct_option: correct
        });

    if (keyError) {
        notify("Question saved, but answer key failed: " + keyError.message);
        return;
    }

    notify("Question added successfully.");

    e.target.reset();

    await loadQuestions(currentExam.id);

});


// 13. PUBLISH EXAM
async function publishExam(examId) {

    const { data: questions, error: qError } = await db
        .from("questions")
        .select("id")
        .eq("exam_id", examId);

    if (qError) {
        notify(qError.message);
        return;
    }

    if (!questions || questions.length === 0) {
        notify("Add questions before publishing.");
        return;
    }

    const { error } = await db
        .from("exams")
        .update({ status: "published" })
        .eq("id", examId);

    if (error) {
        notify(error.message);
        return;
    }

    notify("Exam published successfully.");

    await loadExams();

}


// 14. CLOSE EXAM
async function closeExam(examId) {

    if (!confirm("Are you sure you want to close this exam?")) {
        return;
    }

    const { error } = await db
        .from("exams")
        .update({ status: "closed" })
        .eq("id", examId);

    if (error) {
        notify(error.message);
        return;
    }

    notify("Exam closed.");

    await loadExams();

}


// 15. STUDENT START EXAM
document.getElementById("studentStartForm")?.addEventListener("submit", async e => {

    e.preventDefault();

    const accessCode = document.getElementById("studentAccessCode").value.trim();
    const studentName = document.getElementById("studentName").value.trim();
    const fatherName = document.getElementById("studentFather").value.trim();
    const institutionName = document.getElementById("studentInstitution").value.trim();
    const faculty = document.getElementById("studentFaculty").value.trim();
    const semester = document.getElementById("studentSemester").value.trim();

    if (!accessCode || !studentName || !fatherName) {
        notify("Please complete your information.");
        return;
    }

    const { data, error } = await db.rpc("student_start_exam", {
        p_access_code: accessCode,
        p_student_name: studentName,
        p_father_name: fatherName,
        p_institution_name: institutionName,
        p_faculty: faculty,
        p_semester: semester
    });

    if (error) {
        notify(error.message);
        return;
    }

    const result = Array.isArray(data) ? data[0] : data;

    if (!result || !result.attempt_id || !result.questions) {
        notify("Unable to start exam.");
        return;
    }

    currentAttempt = result.attempt_id;
    currentExam = result.exam;

    examQuestions = result.questions;

    if (examQuestions.length === 0) {
        notify("This exam has no questions.");
        return;
    }

    questionIndex = 0;
    examAnswers = {};

    currentQuestionSeconds =
        Number(currentExam.seconds_per_question) || 20;

    showPage("examPage");

    displayQuestion();

});


// 16. DISPLAY QUESTION
function displayQuestion() {

    if (questionIndex >= examQuestions.length) {
        finishExam();
        return;
    }

    const q = examQuestions[questionIndex];

    const questionNumber = document.getElementById("questionNumber");
    const questionText = document.getElementById("examQuestion");
    const optionsContainer = document.getElementById("examOptions");
    const progress = document.getElementById("examProgress");

    if (questionNumber) {
        questionNumber.textContent =
            `Question ${questionIndex + 1} of ${examQuestions.length}`;
    }

    if (questionText) {
        questionText.textContent = q.question_text;
    }

    if (progress) {
        progress.style.width =
            ((questionIndex + 1) / examQuestions.length * 100) + "%";
    }

    if (!optionsContainer) return;

    optionsContainer.innerHTML = "";

    const options = [
        ["A", q.option_a],
        ["B", q.option_b],
        ["C", q.option_c],
        ["D", q.option_d]
    ];

    options.forEach(([letter, value]) => {

        const button = document.createElement("button");

        button.className = "answer-option";
        button.textContent = `${letter}. ${value}`;

        button.onclick = () => selectAnswer(letter);

        optionsContainer.appendChild(button);

    });

    startQuestionTimer();

}


// 17. SELECT ANSWER
function selectAnswer(letter) {

    if (examAnswers[questionIndex]) return;

    examAnswers[questionIndex] = letter;

    document.querySelectorAll(".answer-option").forEach(button => {

        button.disabled = true;

        if (button.textContent.startsWith(letter + ".")) {
            button.classList.add("selected");
        }

    });

    setTimeout(() => {
        nextQuestion();
    }, 500);

}


// 18. QUESTION TIMER
function startQuestionTimer() {

    clearInterval(questionTimer);

    secondsLeft = currentQuestionSeconds;

    updateTimerDisplay();

    questionTimer = setInterval(() => {

        secondsLeft--;

        updateTimerDisplay();

        if (secondsLeft <= 0) {

            clearInterval(questionTimer);

            nextQuestion();

        }

    }, 1000);

}


function updateTimerDisplay() {

    const timer = document.getElementById("questionTimer");

    if (timer) {
        timer.textContent = secondsLeft;
    }

}


// 19. NEXT QUESTION
function nextQuestion() {

    clearInterval(questionTimer);

    questionIndex++;

    if (questionIndex >= examQuestions.length) {
        finishExam();
        return;
    }

    displayQuestion();

}


// 20. FINISH EXAM
async function finishExam() {

    clearInterval(questionTimer);

    showPage("resultPage");

    const responseList = examQuestions.map((q, index) => ({
        question_id: q.id,
        selected_option: examAnswers[index] || null
    }));

    const { data, error } = await db.rpc("student_submit_exam", {
        p_attempt_id: currentAttempt,
        p_responses: responseList
    });

    if (error) {

        notify("Submission failed: " + error.message);

        const resultMessage = document.getElementById("finalResult");

        if (resultMessage) {
            resultMessage.textContent =
                "Your result could not be submitted. Please contact the administrator.";
        }

        return;
    }

    const result = Array.isArray(data) ? data[0] : data;

    const score = result?.score ?? 0;
    const status = result?.result_status || result?.status || "submitted";

    const scoreElement = document.getElementById("finalScore");
    const statusElement = document.getElementById("finalResult");

    if (scoreElement) {
        scoreElement.textContent = score;
    }

    if (statusElement) {
        statusElement.textContent = status;
    }

}


// 21. ADMIN RESULTS
async function viewExamResults(examId) {

    showPage("resultsAdminPage");

    const { data, error } = await db
        .from("attempts")
        .select("*")
        .eq("exam_id", examId)
        .eq("status", "submitted")
        .order("score", { ascending: false });

    if (error) {
        notify(error.message);
        return;
    }

    const container = document.getElementById("adminResults");

    if (!container) return;

    container.innerHTML = "";

    if (!data || data.length === 0) {
        container.innerHTML = "<p>No results available.</p>";
        return;
    }

    data.forEach((student, index) => {

        const row = document.createElement("div");

        row.className = "result-row";

        row.innerHTML = `
            <span>${index + 1}</span>
            <strong>${safeText(student.student_name)}</strong>
            <span>${safeText(student.father_name)}</span>
            <span>${safeText(student.score)}</span>
            <span>${safeText(student.result_status || student.status)}</span>
        `;

        container.appendChild(row);

    });

    window.currentResults = data;

}


// 22. EXPORT RESULTS CSV
function exportResults() {

    const results = window.currentResults || [];

    if (results.length === 0) {
        notify("No results to export.");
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
        "Result"
    ];

    const rows = results.map((r, index) => [
        index + 1,
        r.student_name,
        r.father_name,
        r.institution_name,
        r.faculty,
        r.semester,
        r.score,
        r.result_status || r.status
    ]);

    const csv = [headers, ...rows]
        .map(row => row.map(value =>
            `"${String(value ?? "").replace(/"/g, '""')}"`
        ).join(","))
        .join("\n");

    const blob = new Blob(
        ["\uFEFF" + csv],
        { type: "text/csv;charset=utf-8;" }
    );

    const url = URL.createObjectURL(blob);

    const link = document.createElement("a");

    link.href = url;
    link.download = "HEWAD-ONLINE-EXAM-RESULTS.csv";

    link.click();

    URL.revokeObjectURL(url);

}


// 23. HOME BUTTON
function openStudentPortal() {
    showPage("studentPage");
}


// 24. EXAM EXIT WARNING
window.addEventListener("beforeunload", event => {

    if (currentAttempt && questionTimer) {

        event.preventDefault();
        event.returnValue = "";

    }

});


// 25. PREVENT RIGHT CLICK DURING EXAM
document.addEventListener("contextmenu", event => {

    if (currentAttempt && questionTimer) {
        event.preventDefault();
    }

});


// 26. CONNECTION CHECK
async function checkConnection() {

    if (!db) {
        notify("Database is not initialized.");
        return;
    }

    const { error } = await db
        .from("institutions")
        .select("id")
        .limit(1);

    if (error) {
        notify("Connection problem: " + error.message);
        return;
    }

    notify("Database connection successful.");

}
