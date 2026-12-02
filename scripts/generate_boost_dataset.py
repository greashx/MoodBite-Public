"""
scripts/generate_boost_dataset.py
High-Entropy Synthetic Training Corpus Generator for MoodBite Engine 3.0.
Fine-tuning corpus realizer for google/flan-t5-small (77M).
Produces 6,400 fully audited, invariant-checked examples.
"""
import json
import os
import random
import re
from typing import Any, Dict, List, Optional, Set, Tuple

SEED = 42
random.seed(SEED)

PROTEINS = [
    "Chicken Breast", "Chicken Thighs", "Pork Chops", "Bacon", "Ground Beef 80/20",
    "Salmon Fillet", "Tuna Steak", "Tofu", "Shrimp", "Pancetta",
    "Prosciutto", "Turkey Mince", "Lamb Chops", "Eggs", "Cod Fillet", "Duck Breast"
]

VEGETABLES = [
    "Broccoli", "Zucchini", "Carrots", "Spinach", "Bell Pepper",
    "Mushrooms", "Asparagus", "Green Beans", "Bok Choy", "Potatoes",
    "Onion", "Cabbage", "Cauliflower", "Garlic", "Shallots",
    "Scallions", "Kale", "Brussels Sprouts", "Snap Peas", "Eggplant",
    "Tomatoes", "Ginger", "Celery", "Leeks", "Fennel"
]

COOKING_FATS = ["Olive Oil", "Sesame Oil", "Unsalted Butter"]

DEGLAZE_LIQUIDS = [
    "Soy Sauce", "Lemon", "Vegetable Broth", "Chicken Broth",
    "Coconut Milk", "White Wine Vinegar", "Heavy Cream", "Dry White Wine", "Red Wine Vinegar"
]

ALL_LIQUIDS_AND_FATS = COOKING_FATS + DEGLAZE_LIQUIDS

ARCHETYPES = [
    "pan-sear", "stir-fry", "frittata", "broth", "simmer-reduction", "skillet-omelet"
]

APPLIANCES = ["stovetop", "air_fryer", "sheet_pan"]

TIERS = ["lazy", "basic", "chef"]

STYLES = ["concise_bistro", "warm_homestyle", "precision_chef", "express_weeknight"]

CUISINES = ["French", "Italian", "Japanese", "Mediterranean", "American", "Spanish", "Cantonese"]

SAFE_TEMPS: Dict[str, Optional[str]] = {
    "Chicken Breast": "74°C (165°F)",
    "Chicken Thighs": "74°C (165°F)",
    "Turkey Mince": "74°C (165°F)",
    "Duck Breast": "74°C (165°F)",
    "Pork Chops": "63°C (145°F)",
    "Lamb Chops": "63°C (145°F)",
    "Ground Beef 80/20": "71°C (160°F)",
    "Salmon Fillet": "63°C (145°F)",
    "Cod Fillet": "63°C (145°F)",
    "Tuna Steak": "52°C (125°F)",
    "Shrimp": "63°C (145°F)",
    "Eggs": "71°C (160°F)",
    "Bacon": None,
    "Pancetta": None,
    "Prosciutto": None,
    "Tofu": None,
}

REST_TIMES: Dict[str, Optional[int]] = {
    "Pork Chops": 300,
    "Lamb Chops": 300,
    "Duck Breast": 300,
    "Chicken Breast": 300,
    "Chicken Thighs": 240,
    "Salmon Fillet": 180,
    "Tuna Steak": 180,
    "Cod Fillet": 120,
    "Ground Beef 80/20": None,
    "Bacon": None,
    "Pancetta": None,
    "Prosciutto": None,
    "Shrimp": None,
    "Eggs": None,
    "Tofu": None,
    "Turkey Mince": None,
}

ALL_KNOWN_ENTITIES = set(PROTEINS + VEGETABLES + ALL_LIQUIDS_AND_FATS + ["Salt", "Black Pepper", "Water"])


def ensure_bold(name: str) -> str:
    return f"**{name}**"


def generate_recipe_instance(idx: int) -> Dict[str, str]:
    archetype = ARCHETYPES[idx % len(ARCHETYPES)]
    appliance = APPLIANCES[(idx // len(ARCHETYPES)) % len(APPLIANCES)]
    tier = TIERS[(idx // (len(ARCHETYPES) * len(APPLIANCES))) % len(TIERS)]
    style = STYLES[(idx // (len(ARCHETYPES) * len(APPLIANCES) * len(TIERS))) % len(STYLES)]
    cuisine = CUISINES[idx % len(CUISINES)]

    is_dual_pork = (idx % 17 == 0)
    is_skin_salmon = (idx % 23 == 0)
    is_single_frittata = (archetype == "frittata" and idx % 7 == 0)

    if is_dual_pork:
        primary_protein = "Pork Chops"
        secondary_protein = "Bacon"
    elif is_skin_salmon:
        primary_protein = "Salmon Fillet"
        secondary_protein = None
    elif is_single_frittata:
        primary_protein = "Eggs"
        secondary_protein = None
    else:
        primary_protein = PROTEINS[idx % len(PROTEINS)]
        secondary_protein = None

    if tier == "chef" and primary_protein in ["Pork Chops", "Chicken Breast", "Tuna Steak"] and (idx % 3 == 0):
        secondary_protein = "Pancetta" if cuisine in ["Italian", "French"] else "Prosciutto"

    active_proteins = [p for p in [primary_protein, secondary_protein] if p is not None]
    veg_pool = [v for v in VEGETABLES if v not in active_proteins]
    num_veg = 1 if tier == "lazy" else (2 if tier == "basic" else 3)
    start_v = (idx * 3) % len(veg_pool)
    active_veg = [veg_pool[(start_v + i) % len(veg_pool)] for i in range(num_veg)]

    fat = COOKING_FATS[(idx + 2) % len(COOKING_FATS)]
    deglaze = DEGLAZE_LIQUIDS[(idx + 5) % len(DEGLAZE_LIQUIDS)]

    if appliance == "air_fryer":
        heat_spec = "200°C (400°F)"
    elif appliance == "sheet_pan":
        heat_spec = "215°C (425°F)"
    else:
        heat_spec = "medium-high heat"

    title = f"{cuisine} {primary_protein} with {active_veg[0]}"
    p_targets = ", ".join(active_proteins)
    v_targets = ", ".join(active_veg)
    step1_targets = f"{p_targets}, {v_targets}, Salt, Black Pepper"
    step1_ast = f"Step 1 (prep, room_temp, 300s): {step1_targets}"

    p_bold = " and ".join([ensure_bold(p) for p in active_proteins])
    v_bold = " and ".join([ensure_bold(v) for v in active_veg])

    if style == "concise_bistro":
        s1_text = f"Step 1: Pat {p_bold} dry with paper towels. Season both sides evenly with {ensure_bold('Salt')} and {ensure_bold('Black Pepper')}. Slice {v_bold} into uniform pieces."
    elif style == "warm_homestyle":
        s1_text = f"Step 1: Start at the cutting board: gently pat your {p_bold} dry and season all over with {ensure_bold('Salt')} and {ensure_bold('Black Pepper')}. Dice the {v_bold} into bite-sized morsels."
    elif style == "precision_chef":
        s1_text = f"Step 1: Mise en place — blot all surface albumen and moisture from the {p_bold} using clean lint-free towels. Apply calibrated {ensure_bold('Salt')} and cracked {ensure_bold('Black Pepper')}. Uniformly mandoline or precision-dice {v_bold}."
    else:
        s1_text = f"Step 1: Fast prep: blot moisture from {p_bold} and sprinkle aggressively with {ensure_bold('Salt')} and {ensure_bold('Black Pepper')}. Quick-chop {v_bold}."

    safe_temp_val = SAFE_TEMPS.get(primary_protein)
    rest_val = REST_TIMES.get(primary_protein)

    s2_extras = f"[{ensure_bold(fat)}]"
    if safe_temp_val:
        s2_extras += f" [safe_temp: {safe_temp_val}]"
    if rest_val:
        s2_extras += f" [rest: {rest_val}s]"

    parallel_clause = ""
    if tier == "lazy":
        parallel_clause = f" [parallel: toss {active_veg[0]} in {ensure_bold(fat)}]"

    step2_ast = f"Step 2 (sear, {heat_spec}, 360s): {primary_protein} {s2_extras}{parallel_clause}"

    if appliance == "air_fryer":
        vessel_phrase = "in the air fryer basket"
        action_verb = f"air-fry at {heat_spec}"
        acoustic_cue = "listen for steady convective hiss"
    elif appliance == "sheet_pan":
        vessel_phrase = "on a lined sheet pan"
        action_verb = f"roast at {heat_spec}"
        acoustic_cue = "watch for vigorous edge sizzle"
    else:
        vessel_phrase = "in the skillet"
        action_verb = f"sear over {heat_spec}"
        acoustic_cue = "listen for an assertive, high-frequency sizzle"

    temp_phrase = f" until reaching an internal biological safety temperature of {safe_temp_val}" if safe_temp_val else ""
    rest_phrase = f", then transfer to a warm board and rest for {rest_val} seconds" if rest_val else ""

    if secondary_protein in ["Bacon", "Pancetta"]:
        bacon_handling = f" Render {ensure_bold(secondary_protein)} first to release lipids, then sear {ensure_bold(primary_protein)} directly in reserved fat."
    else:
        bacon_handling = ""

    if style == "concise_bistro":
        s2_text = f"Step 2: Heat {ensure_bold(fat)} {vessel_phrase}. Lay in {ensure_bold(primary_protein)}.{bacon_handling} {action_verb.capitalize()} for 360 seconds{temp_phrase}{rest_phrase}."
    elif style == "warm_homestyle":
        s2_text = f"Step 2: Warm your {ensure_bold(fat)} {vessel_phrase}. Add the {ensure_bold(primary_protein)}.{bacon_handling} Cook {vessel_phrase} for 360 seconds{temp_phrase}{rest_phrase}."
    elif style == "precision_chef":
        s2_text = f"Step 2: Bring {ensure_bold(fat)} to dynamic shimmer {vessel_phrase}. Introduce {ensure_bold(primary_protein)} to the hot zone; {acoustic_cue}.{bacon_handling} Execute {action_verb} for 360 seconds{temp_phrase}{rest_phrase}."
    else:
        s2_text = f"Step 2: Maillard sear: Add {ensure_bold(fat)} {vessel_phrase}. Drop in {ensure_bold(primary_protein)}.{bacon_handling} Sear for 360 seconds{temp_phrase}{rest_phrase}."

    if tier == "chef":
        step3_ast = f"Step 3 (deglaze_mount, {heat_spec}, 180s): {v_targets}, {deglaze}, Unsalted Butter"
        if appliance == "air_fryer":
            if style == "concise_bistro":
                s3_text = f"Step 3: Toss {v_bold} in {ensure_bold(deglaze)} and cold {ensure_bold('Unsalted Butter')}. Return to the air fryer basket at {heat_spec} for 180 seconds to glaze."
            elif style == "warm_homestyle":
                s3_text = f"Step 3: Coat the tender {v_bold} with rich {ensure_bold(deglaze)} and a pat of {ensure_bold('Unsalted Butter')} in the air fryer basket, shaking gently for 180 seconds."
            elif style == "precision_chef":
                s3_text = f"Step 3: Emulsify mount: combine roasted {v_bold} with {ensure_bold(deglaze)} and cubed cold {ensure_bold('Unsalted Butter')}, redistributing in the air fryer basket for 180 seconds until glossy."
            else:
                s3_text = f"Step 3: Rapid glaze: toss {v_bold} with {ensure_bold(deglaze)} and {ensure_bold('Unsalted Butter')} in the air fryer basket for 180 seconds."
        elif appliance == "sheet_pan":
            if style == "concise_bistro":
                s3_text = f"Step 3: Scatter {v_bold} on a lined sheet pan. Drizzle with {ensure_bold(deglaze)} and dot with {ensure_bold('Unsalted Butter')}. Roast at {heat_spec} for 180 seconds."
            elif style == "warm_homestyle":
                s3_text = f"Step 3: Spread {v_bold} on the baking sheet, splash with flavorful {ensure_bold(deglaze)}, top with {ensure_bold('Unsalted Butter')}, and roast for 180 seconds."
            elif style == "precision_chef":
                s3_text = f"Step 3: Distribute {v_bold} on a lined sheet pan in a single layer. Glaze with {ensure_bold(deglaze)} and finish with mounted {ensure_bold('Unsalted Butter')} at {heat_spec} for 180 seconds."
            else:
                s3_text = f"Step 3: Sheet pan glaze: scatter {v_bold} on the baking sheet, pour over {ensure_bold(deglaze)}, dot with {ensure_bold('Unsalted Butter')}, and roast for 180 seconds."
        else:
            if style == "concise_bistro":
                s3_text = f"Step 3: Deglaze the skillet with {ensure_bold(deglaze)}, dislodging fond. Add {v_bold}. Swirl in cold {ensure_bold('Unsalted Butter')} over low heat for 180 seconds to mount."
            elif style == "warm_homestyle":
                s3_text = f"Step 3: Pour the {ensure_bold(deglaze)} into the skillet, scraping up all those tasty pan drippings. Toss in {v_bold} and melt in {ensure_bold('Unsalted Butter')} for 180 seconds."
            elif style == "precision_chef":
                s3_text = f"Step 3: Deglaze carmelized fond in the skillet using {ensure_bold(deglaze)}. Incorporate {v_bold}. Remove from direct heat and emulsify mount with cold cubed {ensure_bold('Unsalted Butter')} for 180 seconds."
            else:
                s3_text = f"Step 3: Pan finish: splash {ensure_bold(deglaze)} into the skillet, dislodge fond, toss in {v_bold}, and stir in {ensure_bold('Unsalted Butter')} for 180 seconds."
    else:
        step3_ast = f"Step 3 (cook_veg, {heat_spec}, 240s): {v_targets}, {deglaze}"
        if appliance == "air_fryer":
            s3_text = f"Step 3: Add {v_bold} to the air fryer basket. Drizzle with {ensure_bold(deglaze)} and air-fry at {heat_spec} for 240 seconds, shaking the basket halfway to distribute."
        elif appliance == "sheet_pan":
            s3_text = f"Step 3: Toss {v_bold} with {ensure_bold(deglaze)} on a lined sheet pan. Roast at {heat_spec} for 240 seconds until caramelized."
        else:
            s3_text = f"Step 3: Add {v_bold} into the skillet. Deglaze pan with {ensure_bold(deglaze)} and sauté over {heat_spec} for 240 seconds."

    input_prompt = (
        f"generate recipe steps: archetype: {archetype} | cuisine: {cuisine} | title: {title} | "
        f"appliance: {appliance} | tier: {tier} | style: {style} | {step1_ast} | {step2_ast} | {step3_ast}"
    )
    target_text = f"{s1_text}\n{s2_text}\n{s3_text}"
    return {"input_prompt": input_prompt, "target_text": target_text}


def audit_record(prompt: str, target: str) -> List[str]:
    violations = []
    bolded_entities = re.findall(r"\*\*([^*]+)\*\*", target)
    for b in bolded_entities:
        if b not in ALL_KNOWN_ENTITIES:
            violations.append(f"Corrupt or non-canonical bolded token: '{b}'")

    for ent in ALL_KNOWN_ENTITIES:
        pattern = rf"(?<!\*\*)\b{re.escape(ent)}\b(?!\*\*)"
        if re.search(pattern, target):
            violations.append(f"Unbolded entity found in target: '{ent}'")

    prompt_proteins = [p for p in PROTEINS if p in prompt]
    for p in PROTEINS:
        if p not in prompt_proteins and (f"**{p}**" in target or re.search(rf"\b{re.escape(p)}\b", target)):
            violations.append(f"Foreign protein hallucinated: '{p}' not in AST {prompt_proteins}")

    lines = target.split("\n")
    if len(lines) >= 1 and "Step 1:" in lines[0]:
        forbidden_thermal_verbs = [
            "heat", "flame", "skillet", "saucepan", "fryer", "sheet pan",
            "bake", "roast", "boil", "simmer", "sear", "sauté"
        ]
        for v in forbidden_thermal_verbs:
            if re.search(rf"\b{v}\b", lines[0], re.IGNORECASE):
                violations.append(f"Step 1 prep leaked thermal verb/vessel: '{v}' in '{lines[0]}'")

    if "appliance: air_fryer" in prompt:
        for forbidden in ["skillet", "pan", "stovetop", "saucepan", "baking sheet"]:
            if re.search(rf"\b{forbidden}\b", target, re.IGNORECASE):
                violations.append(f"Air fryer step leaked prohibited vessel term: '{forbidden}'")
    elif "appliance: sheet_pan" in prompt:
        for forbidden in ["skillet", "saucepan", "air fryer", "basket"]:
            if re.search(rf"\b{forbidden}\b", target, re.IGNORECASE):
                violations.append(f"Sheet pan step leaked prohibited vessel term: '{forbidden}'")

    prompt_deglazes = [d for d in DEGLAZE_LIQUIDS if d in prompt]
    for d in prompt_deglazes:
        if f"**{d}**" not in target:
            violations.append(f"Deglaze liquid '{d}' omitted from target realization text.")

    return violations


def generate_boost_dataset(output_dir: str = "data"):
    os.makedirs(output_dir, exist_ok=True)
    total_samples = 6400
    val_samples = 640
    train_samples = total_samples - val_samples

    print(f"[BoostDataset] Generating {total_samples} audited synthetic records (train={train_samples}, val={val_samples})...")
    dataset: List[Dict[str, str]] = []
    for i in range(total_samples):
        record = generate_recipe_instance(i)
        errors = audit_record(record["input_prompt"], record["target_text"])
        if errors:
            raise ValueError(f"Record {i} failed invariant gate:\n" + "\n".join(errors))
        dataset.append(record)

    train_data = dataset[:train_samples]
    val_data = dataset[train_samples:]

    # Save as JSON
    train_json_path = os.path.join(output_dir, "train_boost_6400.json")
    val_json_path = os.path.join(output_dir, "val_boost_640.json")
    with open(train_json_path, "w", encoding="utf-8") as f:
        json.dump(train_data, f, indent=2)
    with open(val_json_path, "w", encoding="utf-8") as f:
        json.dump(val_data, f, indent=2)

    # Also save as standard JSONL for direct Trainer compatibility
    train_jsonl_path = os.path.join(output_dir, "synthetic_recipes_train.jsonl")
    val_jsonl_path = os.path.join(output_dir, "synthetic_recipes_val.jsonl")
    with open(train_jsonl_path, "w", encoding="utf-8") as f:
        for r in train_data:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")
    with open(val_jsonl_path, "w", encoding="utf-8") as f:
        for r in val_data:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")

    print(f"[BoostDataset] Successfully created:")
    print(f"  - {train_json_path} ({len(train_data)} records)")
    print(f"  - {val_json_path} ({len(val_data)} records)")
    print(f"  - {train_jsonl_path} ({len(train_data)} records)")
    print(f"  - {val_jsonl_path} ({len(val_data)} records)")


if __name__ == "__main__":
    generate_boost_dataset()
