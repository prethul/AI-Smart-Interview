from .ai import Analysis, Batch, Evaluation, Question


def generate(data, c):
    if "responses" not in data:
        questions = [
            "How do you plan a project?",
            "Describe a technical trade-off.",
            "What would you do when a release fails?",
            "How do you measure quality?",
            "How would you mentor a new teammate?",
        ]
        if data["language"] == "Bangla":
            questions = [
                "কীভাবে কাজের পরিকল্পনা করেন?",
                "একটি জটিল সিদ্ধান্তের উদাহরণ দিন।",
                "কাজে সমস্যা হলে কী করবেন?",
                "কাজের মান কীভাবে যাচাই করেন?",
                "নতুন সহকর্মীকে কীভাবে সাহায্য করবেন?",
            ]
        return (
            Batch(
                questions=[
                    Question(
                        question=q,
                        category="Practice",
                        difficulty=["Easy", "Medium", "Hard", "Medium", "Hard"][i]
                        if data["difficulty"] == "Mixed"
                        else data["difficulty"],
                        expected_concepts=["Example"],
                        rubric=["Clarity"],
                    )
                    for i, q in enumerate(questions[: data["question_count"]])
                ]
            ),
            100,
            100,
        )
    rows = [
        Analysis(
            score=80 if x["answer_text"] else 0,
            feedback="Local demo fixture. No AI assessment.",
            correct_concepts=[],
            missing_concepts=[],
            suggested_answer="Describe the problem, your action and the outcome.",
            tips="Include an example.",
        )
        for x in data["responses"]
    ]
    n = round(sum(x.score for x in rows) / len(rows))
    return (
        Evaluation(
            technical_score=n,
            communication_score=n,
            problem_solving_score=n,
            relevance_score=n,
            completeness_score=n,
            strengths=["Sample strength"],
            improvements=["Practice concise examples"],
            topics=["Structured answers"],
            summary="Local fixture only. This score does not assess your performance.",
            learning_plan=[
                "Review the role",
                "Choose examples",
                "Explain your decisions",
                "Practice a scenario",
                "Time each answer",
                "Review notes",
                "Repeat the interview",
            ],
            question_analysis=rows,
        ),
        120,
        230,
    )
