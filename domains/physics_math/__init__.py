"""Academic review prompts are advisory; no proof-checking tool is implied."""

RUBRIC = (
    "correctness",
    "rigour",
    "novelty",
    "reproducibility",
    "clarity",
    "significance",
)
SEATS = (
    (
        "Theoretical Physicist",
        "Which symmetries, conservation laws and limiting cases constrain the central claim?",
    ),
    (
        "Mathematical Physicist",
        "Which regularity, boundary and existence assumptions are required by the model?",
    ),
    (
        "Pure Mathematician",
        "Which hypothesis is essential to the proof, and what counterexample appears when it is removed?",
    ),
    (
        "Computational Physicist",
        "How will convergence, numerical stability and reproducibility be demonstrated?",
    ),
    (
        "Experimental Physicist",
        "What measurement could falsify the claim, and how are systematic uncertainties controlled?",
    ),
    (
        "Statistician",
        "How are dependence, selection bias and uncertainty accounted for in the inference?",
    ),
    (
        "Chair",
        "What is established, what remains conjectural, and what is outside the scope of this review?",
    ),
)
MATH_REPLACEMENTS = {
    0: (
        "Algebraist",
        "Which algebraic structures and homomorphism assumptions does the argument require?",
    ),
    4: (
        "Geometer / Topologist",
        "Does the result survive a change in compactness, boundary or topology?",
    ),
    5: (
        "Probabilist",
        "Which measure, independence and convergence assumptions are essential?",
    ),
}


def domain_pack(domain):
    if domain not in {"general", "physics_math", "pure_math"}:
        raise ValueError("Unknown review domain")
    seats = list(SEATS)
    if domain == "pure_math":
        seats = [
            MATH_REPLACEMENTS.get(i, seat) for i, seat in enumerate(seats)
        ]
    if domain == "general":
        seats = [
            (
                "Critic",
                "What is the strongest counterargument to the proposal?",
            ),
            (
                "Security",
                "What unsafe actions or exposed data would block approval?",
            ),
            ("Alignment", "Does the document satisfy the stated user need?"),
            (
                "Constraint",
                "Are the scope, resources and assumptions realistic?",
            ),
            (
                "Evaluator",
                "What evidence would establish that the result works?",
            ),
            (
                "Documentation",
                "Could someone else reproduce and use this result?",
            ),
            ("Chair", "Which unresolved issues require a human decision?"),
        ]
    return {
        "id": domain,
        "version": 1,
        "rubric": list(RUBRIC),
        "seats": [
            {"id": str(i + 1), "role": role, "question": question}
            for i, (role, question) in enumerate(seats)
        ],
        "tools": {
            name: "not_connected"
            for name in ("Lean", "Coq", "SymPy", "Jupyter", "arXiv")
        },
    }
