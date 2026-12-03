"""Narrative structuring and video essay outline generator for YouTube explainers."""
import re
from typing import List, Dict, Any, Optional
from app.schemas.project import NarrativeAngleOption


def generate_narrative_angles(
    topic: str,
    actors: List[str],
    chokepoints: List[str],
    keywords: List[str],
) -> List[NarrativeAngleOption]:
    """Generate 4 distinct video essay hooks and angles for long-form explainers."""
    # Templates ask questions and never assert: nothing here has been checked against the coverage.
    def option(id, title, premise, question, tension, emotion, tone):
        return NarrativeAngleOption(
            angle_type=id, id=id, title=title, thesis=premise, premise=premise, core_question=question,
            key_tension=tension, target_emotion=emotion, tone=tone,
        )

    place = chokepoints[0] if chokepoints else None
    sides = f"{actors[0]} and {actors[1]}" if len(actors) > 1 else (actors[0] if actors else "each side")

    is_india = any("india" in a.lower() for a in actors) or "india" in topic.lower() or any(
        chk in [
            "Line of Actual Control (LAC)",
            "Siliguri Corridor (Chicken's Neck)",
            "Andaman & Nicobar Gateway (Malacca Approach)",
            "Indian Ocean Region (IOR)",
            "Chabahar Port Corridor",
            "Galwan Valley",
            "Pangong Tso",
            "Doklam Plateau",
        ]
        for chk in chokepoints
    )

    geography = option(
        "chokepoint_physics" if is_india else "resource_economic",
        f"Geography: what {place} changes" if place else "Money and trade: who pays",
        f"Explain what the sources say about {place}, and who depends on it." if place
        else "Follow the costs the sources report: trade, energy, prices and supply chains.",
        f"What would change if access to {place} changed?" if place else "Who gains and who loses economically?",
        "Access vs control" if place else "Supply security vs political goals", "Curiosity", "Explanatory",
    )
    deterrence = option(
        "deterrence_game_theory", "Escalation: what could go wrong",
        f"Set out the choices facing {sides}, and what each could trigger.",
        "What would make this escalate, and what would calm it?", "Deterrence vs provocation", "Tension", "Analytical",
    )
    if is_india:
        return [
            option("strategic_autonomy", "India's choices: how New Delhi is positioned",
                   "Explain India's interests and options here, using what the sources report.",
                   "Which of India's options carries the least risk?", "Autonomy vs alignment", "Understanding", "Analytical"),
            geography,
            option("geoeconomic_resilience", "Economy: what it means for India",
                   "Follow the reported effects on India's trade, technology, energy and supply chains.",
                   "What does this cost India, and what does it open up?", "Growth vs exposure", "Curiosity", "Explanatory"),
            deterrence,
        ]
    return [
        geography,
        option("historical_grievance", "History: how it got here",
               "Trace the earlier events the sources point to, and how they led to this one.",
               "Which earlier decision matters most today?", "Past vs present", "Discovery", "Historical"),
        deterrence,
        option("proxy_friction", "Outside powers: who else is involved",
               "Map the outside governments and groups the sources connect to this story, and what they want.",
               "Whose interests shape what happens next?", "Local goals vs outside interests", "Intrigue", "Investigative"),
    ]


def generate_documentary_outline(
    topic: str,
    selected_angle: Optional[str],
    actors: List[str],
    chokepoints: List[str],
    target_duration_mins: int = 15,
) -> Dict[str, Any]:
    """Construct 5-Act video essay documentary structure with B-roll map cues."""
    actor_str = ", ".join(actors[:3]) if actors else "Major Global Powers"
    primary_actor = actors[0] if actors else "these states"
    chokepoint_str = chokepoints[0] if chokepoints else "Strategic Chokepoints"

    # Act boundaries keep the same proportions at any length.
    marks = [round(target_duration_mins * 60 * f) for f in (0, 11 / 60, 25 / 60, 0.7, 0.9, 1)]
    clock = [f"{m // 60:02d}:{m % 60:02d}" for m in marks]

    acts = [
        {
            "act_number": 1,
            "title": "Act I: What Happened",
            "timecode": f"{clock[0]} - {clock[1]}",
            "narrative_focus": (
                f"Introduce the sudden crisis around {topic}. Present the counter-intuitive paradox: "
                f"why a seemingly isolated event threatens worldwide stability."
            ),
            "key_questions": [
                f"What just happened in {topic} that the mainstream news missed?",
                f"Why is {actor_str} suddenly mobilizing resources?",
            ],
            "b_roll_and_visual_cues": [
                "Dark 3D topographic globe animation zooming into satellite imagery of the flashpoint.",
                "Fast-paced news montage with kinetic typography of alarming headlines.",
                "Infographic: Distance from flashpoint to major international shipping routes.",
            ],
        },
        {
            "act_number": 2,
            "title": "Act II: How It Got Here",
            "timecode": f"{clock[1]} - {clock[2]}",
            "narrative_focus": (
                f"Rewind 30-70 years. Show archival maps, forgotten treaties, and the geopolitical realignment "
                f"that trapped {primary_actor if actors else 'these states'} into this corner."
            ),
            "key_questions": [
                "Which historical treaty drew these disputed lines?",
                "What promises were broken in previous diplomatic accords?",
            ],
            "b_roll_and_visual_cues": [
                "Parchment-style animated historical maps showing changing borders across the 20th century.",
                "Black-and-white archival footage of treaty signings and declassified state cables.",
                "Split-screen timeline comparing competing national historical narratives.",
            ],
        },
        {
            "act_number": 3,
            "title": "Act III: Power and Leverage",
            "timecode": f"{clock[2]} - {clock[3]}",
            "narrative_focus": (
                f"Examine the real leverage points: military deployments, weapon systems, "
                f"supply-chain monopolies, and control over {chokepoint_str}."
            ),
            "key_questions": [
                f"Who holds the military high ground, and what are their doctrine constraints?",
                "What economic levers (sanctions, gas, chips, ports) are being quietly weaponized?",
            ],
            "b_roll_and_visual_cues": [
                "Animated defense diagrams: Radar coverage bubbles, anti-ship missile ranges, naval choke points.",
                "Sankey diagram showing global supply chain dependencies and export volume at risk.",
                "Side-by-side military force comparison infographic.",
            ],
        },
        {
            "act_number": 4,
            "title": "Act IV: What Could Happen Next",
            "timecode": f"{clock[3]} - {clock[4]}",
            "narrative_focus": (
                "Walk through probabilistic scenario planning: "
                "1. Frozen Conflict / Cold Peace. 2. Sudden Miscalculated Escalation. 3. Backchannel Diplomatic Compromise."
            ),
            "key_questions": [
                "What is the single trigger event that could escalate this tomorrow?",
                "What does each side need to save face in a diplomatic settlement?",
            ],
            "b_roll_and_visual_cues": [
                "3-branch decision tree diagram illustrating game-theoretic payoffs.",
                "Red-tinted map overlay showing potential escalation spillover corridors.",
            ],
        },
        {
            "act_number": 5,
            "title": "Act V: What It Means",
            "timecode": f"{clock[4]} - {clock[5]}",
            "narrative_focus": (
                f"Zoom out to the global macro perspective. Conclude what {topic} tells us about "
                f"the changing international order and the future of global alliances."
            ),
            "key_questions": [
                "What does this teach us about the fragilities of our modern world?",
                "What specific indicator should viewers watch next week?",
            ],
            "b_roll_and_visual_cues": [
                "Cinematic high-contrast world map showing shifting alliance blocs.",
                "Final thought-provoking quote card and call-to-action for viewer comments.",
            ],
        },
    ]

    # Prompts for the writer, not narration: an opening must come from a sourced fact.
    hook_variants = [
        {
            "type": "strongest_fact",
            "hook_text": "Open on the most surprising fact in your claims that is confirmed, and say who reported it.",
            "suggested_broll": "Footage or a graphic of that one fact.",
        },
        {
            "type": "provocative_question",
            "hook_text": f"Open on the question viewers most need answered about {topic}.",
            "suggested_broll": "A locator map of the places involved.",
        },
        {
            "type": "key_moment",
            "hook_text": "Open on one dated event from the timeline, described exactly as it was reported.",
            "suggested_broll": "The date on screen, then footage from that day.",
        },
    ]

    # Populate frontend-compatible aliases
    for act in acts:
        act["target_timestamp"] = act["timecode"]
        act["narration_lead"] = act["narrative_focus"]
        act["visual_cues"] = act["b_roll_and_visual_cues"]

    for hook in hook_variants:
        hook["label"] = hook["type"].replace("_", " ").title()
        hook["narration"] = hook["hook_text"]
        hook["visual_cue"] = hook["suggested_broll"]

    return {
        "acts": acts,
        "hook_variants": hook_variants,
        "visual_prompts": [
            {
                "category": "3D Topographic Map",
                "prompt": "3D map fly-through of maritime choke points with bathymetric depth markers.",
                "duration_seconds": 6,
            },
            {
                "category": "Archival Split-Screen",
                "prompt": "Historical treaty comparison split-screen with annotated clauses.",
                "duration_seconds": 8,
            },
            {
                "category": "Macroeconomic Infographic",
                "prompt": "Sanction impact charts and sovereign debt risk curves.",
                "duration_seconds": 5,
            },
        ],
    }
