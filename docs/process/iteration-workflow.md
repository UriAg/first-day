# Chapter design and iteration workflow

> How each iteration of a chapter is designed, validated and closed.
> Claude iterates autonomously following this workflow. Uri contributes observations and answers questions, and the iteration closes with a joint review.
> This document is the basis for the agents in step 2.
> It is the cycle for one script. The whole path of a course, from the idea to the catalog, is in [How a course is made](new-course.md).

---

## 1. Roles

| Who        | What they do                                                                                                    |
| ---------- | --------------------------------------------------------------------------------------------------------------- |
| **Claude** | Researches, designs, decides, validates with the rubric and the playtest, documents every decision and its why. |
| **Uri**    | Contributes observations and real experience, answers specific questions and approves the close.                |

### What Claude decides and what Uri decides

- **Claude decides, without asking:** structure of acts and missions, order of concepts, teaching traps, visualizations, texts, what goes into each block's MVP (within the agreed scope).
- **Ask Uri:** scope changes (adding or removing acts from a delivery), anything that contradicts his real experience, product decisions (target audience, overall tone, site name) and anything irreversible (publishing, pushing to the repo).

---

## 2. Cycle of an iteration

```
1. Inputs        →  2. Design   →  3. Validation    →  4. Adjust  →  5. Close
research,           script /       rubric +            fix           summary,
Uri's experience,   changes        mental playtest     findings      review with Uri,
observations                       (3 profiles)        (back to 3    test, commit
                                                       if needed)
```

1. **Inputs.** Gather what feeds the iteration: the topic research, Uri's experience (as reinforcement, not as the basis), the observations from the previous iteration and the pending-items log.
2. **Design.** Write or modify the script following the [chapter template](../content/chapter-template.md) and the [teaching principles](../content/teaching-principles.md).
3. **Validation.** Run the **rubric** (section 3) and the **mental playtest** with three profiles (section 4). Every finding is noted.
4. **Adjust.** Fix the findings. If a change is big, validate the affected part again.
5. **Close.** Record the iteration in the chapter log (section 5), present a summary to Uri, adjust with his observations and, when there is code, test it and commit it.

Once the simulator exists, a step is added between 4 and 5: **real playtest**, playing the chapter in the app with each profile.

---

## 3. Validation rubric

Each criterion is marked ✅, ⚠️ (passes with reservations) or ❌. An iteration cannot close with any ❌.

### A. Teaching

- A1. Each mission raises **the need before the command**.
- A2. At most **two new concepts** per mission.
- A3. **No concept is used before it is introduced**, either as a goal or as a hint (dependency check).
- A4. Each concept has its **Manual entry with the why**: what happens underneath.
- A5. Each concept has a **visualization** on the Map.
- A6. Concepts are **reused** in later missions; they do not appear once and get forgotten.
- A7. Each act ends with an **unguided challenge** that forces the user to remember what they learned.
- A8. Traps are **not forced**: if the user avoids the mistake, they still get the explanation of why the other path fails.
- A9. **No outside knowledge** (principle 26). List every command and concept that is not of the course's technology. Each one is in `assumes`, is given ready to use, or goes.
- A10. **The user practices** (principles 21 and 22): count what they do and what is done or told for them. A mission where they only watch or answer needs a reason.

### B. Narrative

- B1. Each mission is **motivated** by the story (a ticket, a request, an event).
- B2. There is **continuity**: the state and facts of a mission are consistent with the previous ones.
- B3. Characters have a consistent voice. The mentor can be wrong, but does not deceive.
- B4. **No real data** about companies or people: everything is fictional.

### C. Technical realism

- C1. Commands, flags, error messages and outputs **match real Docker**. When in doubt, check the official documentation.
- C2. The causes of incidents are **plausible in production**.
- C3. The simulator's simplifications **do not teach something false**. If something is simplified, the Manual says so.
- C4. Every output the act needs has a **capture** of the version in `course.json` (principle 27).

### D. Feasibility

- D1. Every command and flag the script requires is in the block's **list of supported commands**.
- D2. Each validation can be expressed as a **condition on the state** or an answer from the user.
- D3. Each act has a **deterministic initial state**, so it can be entered directly.

### E. Playability

- E1. **No dead ends**: there is always tiered help and a way to restart the act.
- E2. **Valid alternative paths** are accepted, and dangerous ones get narrative feedback.
- E3. There is **variety** of mission types: not everything can be "answer in the chat".
- E4. The estimated length of each act is **15 to 25 minutes**.

### F. Scope

- F1. The block fits the **agreed delivery** (for example, the MVP = Acts 1 to 3).
- F2. What is left out is **recorded as pending**, not lost.

---

## 4. Mental playtest: three profiles

Walk through each mission "in the shoes" of each profile and note where they get stuck, get bored or learn something wrong.

| Profile          | Who they are                                                                                                      | What they catch                                                                             |
| ---------------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| **Novice**       | Can program and use the terminal, but has never used Docker.                                                      | Conceptual jumps, unexplained jargon, steps that assume prior knowledge.                    |
| **Practitioner** | Uses Docker at work "by heart", without really understanding the why (like Uri when he started).                  | Whether the mission adds the why or is just repetition; whether the traps are real.         |
| **Breaker**      | Expert or curious: takes shortcuts, uses alternative flags and tries dangerous things (`down`, `rm -f`, `prune`). | Validations that are too rigid, inconsistent states, missing feedback on dangerous actions. |

---

## 5. Iteration log

Each chapter has a file `chapters/<slug>/iterations.md`. For each iteration, record:

- **Version** and date
- **Inputs** used
- **Decisions** made, with their why
- **Rubric result** (only ⚠️ and ❌, with details)
- **Playtest findings** per profile
- **Changes** applied
- **Pending items** for the next iteration
- **Questions for Uri** (if any)
