import type { AppLanguage } from "../../i18n/types";
import type { DishArchetype, FlavorProfile } from "../types";
import type { CulinaryCategoryId } from "./culinaryCategories";
import { resolveCulinaryItem } from "./culinaryRegistry";
import type { PantrySlotItem } from "./cookingDag";

/**
 * MoodBite Engine 4.0 — Wave 4.1:
 * Declarative "Named Culinary Classics" Motif Library
 *
 * Matches recognizable pantry combinations (guarded by `minFoodSlots >= 2`
 * so sparse 1-item pantries keep deterministic technique names) and supplies
 * culturally authentic EN/RU/DE titles, subtitles, flavor anchors, and preferred
 * DAG archetypes while still compiling exact CSP timings & USDA safety gates.
 */

export interface MotifPredicateGroup {
  categories?: CulinaryCategoryId[];
  keys?: string[];
  pattern?: RegExp;
}

export interface CulinaryMotif {
  id: string;
  preferredArchetype: DishArchetype;
  cuisineTag: string;
  flavorProfile: FlavorProfile;
  /** Minimum distinct non-staple, non-oil food components required */
  minFoodSlots: number;
  requiredGroups: MotifPredicateGroup[];
  forbiddenPattern?: RegExp;
  weightBonus?: number;
  titles: Record<AppLanguage, string>;
  subtitles: Record<AppLanguage, string>;
  flavorAnchors: Record<AppLanguage, string>;
}

export interface MotifMatchResult {
  motif: CulinaryMotif;
  score: number;
}

interface SlotMeta {
  slot: PantrySlotItem;
  canonical: string;
  nameLower: string;
  categoryId: CulinaryCategoryId | undefined;
  isSubstantive: boolean;
}

function precomputeSlotMetas(foodSlots: PantrySlotItem[]): SlotMeta[] {
  return foodSlots.map((slot) => {
    const reg = resolveCulinaryItem(slot.name);
    const nameLower = slot.name.toLowerCase();
    const canonical = (reg?.canonicalKey ?? nameLower).toLowerCase();
    const isSubstantive =
      !slot.isStaple &&
      (!reg || (reg.categoryId !== "cooking_lipid" && reg.categoryId !== "dry_bloom_spice"));
    return {
      slot,
      canonical,
      nameLower,
      categoryId: reg?.categoryId,
      isSubstantive,
    };
  });
}

function matchesGroup(meta: SlotMeta, group: MotifPredicateGroup): boolean {
  if (group.categories && meta.categoryId && group.categories.includes(meta.categoryId)) {
    return true;
  }
  if (group.keys && group.keys.some((k) => meta.canonical === k || meta.canonical.includes(k))) {
    return true;
  }
  if (group.pattern && (group.pattern.test(meta.canonical) || group.pattern.test(meta.nameLower))) {
    return true;
  }
  return false;
}

export const CULINARY_MOTIFS: CulinaryMotif[] = [
  {
    id: "shakshuka",
    preferredArchetype: "braise",
    cuisineTag: "Mediterranean",
    flavorProfile: "tomato-acidic",
    minFoodSlots: 2,
    requiredGroups: [
      { categories: ["avian_egg"] },
      { keys: ["diced tomatoes", "canned tomatoes", "passata", "tomatoes", "cherry tomatoes"] },
    ],
    forbiddenPattern: /\bpasta|spaghetti|linguine\b/i,
    weightBonus: 18,
    titles: {
      en: "Spiced Skillet Shakshuka",
      ru: "Пряная шакшука на сковороде",
      de: "Würzige Pfannen-Shakshuka",
    },
    subtitles: {
      en: "Poached eggs nestled in rich simmered tomato and aromatic base",
      ru: "Яйца-пашот в насыщенном пряном томатном соусе",
      de: "Pochierte Eier in geschmorter, aromatischer Tomatenbasis",
    },
    flavorAnchors: {
      en: "Sweet blistered tomato, warm spice & velvety yolk",
      ru: "Томатная кислинка, тёплые специи и нежный желток",
      de: "Süße Schmortomate, Gewürzwärme & samtiges Eigelb",
    },
  },
  {
    id: "aglio-e-olio",
    preferredArchetype: "toss",
    cuisineTag: "Italian",
    flavorProfile: "herb-garlic",
    minFoodSlots: 2,
    requiredGroups: [
      { categories: ["boil_pasta"], pattern: /\b(spaghetti|linguine|pasta)\b/i },
      { keys: ["garlic"] },
    ],
    forbiddenPattern:
      /\b(heavy cream|coconut milk|passata|canned tomatoes|diced tomatoes|beef|chicken)\b/i,
    weightBonus: 16,
    titles: {
      en: "Classic Pasta Aglio e Olio",
      ru: "Паста Алио и Олио с чесноком",
      de: "Klassische Pasta Aglio e Olio",
    },
    subtitles: {
      en: "Silky starchy pasta glossed in fragrant garlic olive oil infusion",
      ru: "Шелковистая паста в ароматной чесночно-оливковой эмульсии",
      de: "Seidige Pasta in aromatischem Knoblauch-Olivenöl-Sud",
    },
    flavorAnchors: {
      en: "Toasted garlic aroma, olive fruitiness & starchy silk",
      ru: "Золотистый чеснок, оливковое масло и крахмальная эмульсия",
      de: "Röstknoblauch, fruchtiges Olivenöl & Emulsionsglanz",
    },
  },
  {
    id: "egg-fried-rice",
    preferredArchetype: "toss",
    cuisineTag: "Asian",
    flavorProfile: "soy-ginger",
    minFoodSlots: 3,
    requiredGroups: [
      { keys: ["rice", "jasmine rice", "cooked rice"] },
      { categories: ["avian_egg"] },
      { keys: ["soy sauce", "green onions", "scallions", "garlic"] },
    ],
    forbiddenPattern: /\bpasta|spaghetti|passata\b/i,
    weightBonus: 18,
    titles: {
      en: "Wok-Style Egg Fried Rice",
      ru: "Жареный рис с яйцом по-азиатски",
      de: "Wok-Gebratener Eierreis",
    },
    subtitles: {
      en: "High-heat tossed grains streaked with golden egg curds and umami",
      ru: "Рассыпчатый рис с золотистым яйцом и ноткой соевого умами",
      de: "Körniger Reis aus dem Wok mit zartem Rührei und Umami-Note",
    },
    flavorAnchors: {
      en: "Savory toasted rice, silky egg & soy aroma",
      ru: "Ароматный обжаренный рис, нежное яйцо и умами",
      de: "Röstreis, zartes Ei & Soja-Umami",
    },
  },
  {
    id: "tortilla-espanola",
    preferredArchetype: "frittata",
    cuisineTag: "Mediterranean",
    flavorProfile: "homestyle-savory",
    minFoodSlots: 2,
    requiredGroups: [{ keys: ["potatoes"] }, { categories: ["avian_egg"] }, { keys: ["onion"] }],
    forbiddenPattern: /\bpasta|rice|chicken|beef\b/i,
    weightBonus: 16,
    titles: {
      en: "Spanish Tortilla Española",
      ru: "Испанская картофельная тортилья",
      de: "Spanische Tortilla Española",
    },
    subtitles: {
      en: "Tender caramelized potatoes and onion bound in a golden egg cake",
      ru: "Томлёный картофель с луком в пышной золотистой яичной основе",
      de: "Zarte geschmorte Kartoffel-Zwiebel-Basis im saftigen Eierkuchen",
    },
    flavorAnchors: {
      en: "Sweet caramelized onion, tender potato & rich egg",
      ru: "Сладкий карамелизованный лук, нежный картофель и яйцо",
      de: "Süße Röstzwiebel, zarte Kartoffel & Ei",
    },
  },
  {
    id: "black-bean-quesadilla",
    preferredArchetype: "handheld-wrap",
    cuisineTag: "Mexican",
    flavorProfile: "smoky-citrus",
    minFoodSlots: 2,
    requiredGroups: [
      { keys: ["tortillas"] },
      { keys: ["black beans", "canned black beans", "canned beans"] },
      { categories: ["melting_umami_cheese"] },
    ],
    weightBonus: 20,
    titles: {
      en: "Crispy Black Bean Quesadillas",
      ru: "Хрустящие кесадильи с фасолью и сыром",
      de: "Knusprige Schwarze-Bohnen-Quesadillas",
    },
    subtitles: {
      en: "Blistered folded tortillas oozing melted cheese and smoky beans",
      ru: "Подрумяненные тортильи с тягучим сыром и пряной чёрной фасолью",
      de: "Kross getoastete Tortillas mit geschmolzenem Käse und Bohnen",
    },
    flavorAnchors: {
      en: "Crisp toasted tortilla crust & creamy melted filling",
      ru: "Хрустящая корочка и кремовая сырно-фасолевая начинка",
      de: "Knusprige Tortilla & cremig-würzige Füllung",
    },
  },
  {
    id: "tuscan-garlic-cream",
    preferredArchetype: "pan-sear",
    cuisineTag: "Italian",
    flavorProfile: "herb-garlic",
    minFoodSlots: 3,
    requiredGroups: [
      { categories: ["poultry_cutlet", "poultry_dark", "cooked_legume", "skin_on_fish"] },
      { categories: ["creamy_cooking_base"] },
      { keys: ["spinach", "cherry tomatoes", "tomatoes", "garlic"] },
    ],
    weightBonus: 16,
    titles: {
      en: "Creamy Tuscan Garlic Skillet",
      ru: "Сливочное тосканское жаркое с чесноком",
      de: "Cremige Toskanische Knoblauch-Pfanne",
    },
    subtitles: {
      en: "Golden seared protein folded into velvety garlic cream and wilted greens",
      ru: "Румяное основное блюдо в шелковистом сливочно-чесночном соусе со шпинатом",
      de: "Goldbraun angebraten in samtiger Knoblauch-Sahnesauce mit Spinat",
    },
    flavorAnchors: {
      en: "Velvety garlic cream, savory fond & wilted spinach",
      ru: "Нежные чесночные сливки, поджаристая основа и зелень",
      de: "Samtige Knoblauchsahne & geschmorte Aromatik",
    },
  },
  {
    id: "med-chickpea-feta-bowl",
    preferredArchetype: "composed-bowl",
    cuisineTag: "Mediterranean",
    flavorProfile: "herb-garlic",
    minFoodSlots: 3,
    requiredGroups: [
      { keys: ["chickpeas", "canned beans"] },
      { keys: ["cucumber", "tomatoes", "cherry tomatoes"] },
      { keys: ["feta", "lemon", "tahini"] },
    ],
    weightBonus: 20,
    titles: {
      en: "Mediterranean Chickpea & Feta Bowl",
      ru: "Средиземноморский боул с нутом и фетой",
      de: "Mediterrane Kichererbsen-Feta-Bowl",
    },
    subtitles: {
      en: "No-scorch crisp produce layered with creamy legumes and briny feta",
      ru: "Хрустящие свежие овощи с пряным нутом, лимоном и рассольной фетой",
      de: "Knackiges Gemüse geschichtet mit Kichererbsen und würzigem Feta",
    },
    flavorAnchors: {
      en: "Bright citrus, briny cheese & cool cucumber crunch",
      ru: "Яркий лимон, пикантная фета и хрустящие овощи",
      de: "Frische Zitrone, salziger Feta & knackige Gurke",
    },
  },
  {
    id: "bistro-tuna-melt",
    preferredArchetype: "handheld-wrap",
    cuisineTag: "Quick Bistro",
    flavorProfile: "homestyle-savory",
    minFoodSlots: 2,
    requiredGroups: [
      { keys: ["bread", "crusty bread", "pita", "tortillas"] },
      { keys: ["canned tuna"] },
      { categories: ["melting_umami_cheese"] },
    ],
    weightBonus: 20,
    titles: {
      en: "Bistro Crispy Tuna & Cheese Melt",
      ru: "Хрустящий сэндвич-мелт с тунцом и сыром",
      de: "Bistro Thunfisch-Käse-Melt",
    },
    subtitles: {
      en: "Golden pan-toasted bread filled with savory tuna and bubbling cheese",
      ru: "Поджаренный до хруста хлеб с сочным тунцом и расплавленным сыром",
      de: "Goldbraun geröstetes Brot mit herzhaftem Thunfisch und Schmelzkäse",
    },
    flavorAnchors: {
      en: "Toasted buttered crust & savory melted cheese",
      ru: "Хрустящая корочка и тягучий расплавленный сыр",
      de: "Krosse Kruste & herzhafter Schmelzkäse",
    },
  },
  {
    id: "med-tuna-power-bowl",
    preferredArchetype: "composed-bowl",
    cuisineTag: "Mediterranean",
    flavorProfile: "herb-garlic",
    minFoodSlots: 3,
    requiredGroups: [
      { keys: ["canned tuna"] },
      { keys: ["cucumber", "avocado", "cherry tomatoes", "tomatoes"] },
      { keys: ["lemon", "olive oil", "mayo", "mayonnaise", "feta"] },
    ],
    forbiddenPattern: /\bbread|tortilla|pita\b/i,
    weightBonus: 18,
    titles: {
      en: "Fresh Mediterranean Tuna Salad Bowl",
      ru: "Свежий средиземноморский боул с тунцом",
      de: "Mediterrane Thunfisch-Salat-Bowl",
    },
    subtitles: {
      en: "Cool flaky tuna tossed with crisp garden crunch and zesty vinaigrette",
      ru: "Нежный тунец со свежими хрустящими овощами и яркой заправкой",
      de: "Saftiger Thunfisch mit knackigem Gemüse und frischem Dressing",
    },
    flavorAnchors: {
      en: "Bright citrus emulsion, savory tuna & cool crunch",
      ru: "Цитрусовая заправка, тунец и свежий хруст",
      de: "Zitrusfrische, herzhafter Thunfisch & Gemüse-Crunch",
    },
  },
  {
    id: "garlic-butter-salmon",
    preferredArchetype: "pan-sear",
    cuisineTag: "Nordic",
    flavorProfile: "herb-garlic",
    minFoodSlots: 2,
    requiredGroups: [{ categories: ["skin_on_fish"] }, { keys: ["butter", "garlic", "lemon"] }],
    weightBonus: 15,
    titles: {
      en: "Crispy-Skin Garlic Butter Salmon",
      ru: "Лосось с хрустящей корочкой в чесночном масле",
      de: "Knuspriger Knoblauchbutter-Lachs",
    },
    subtitles: {
      en: "Crisp skin-side seared salmon basted with foaming garlic herb butter",
      ru: "Нежное филе лосося с золотистой кожицей в ароматном чесночном масле",
      de: "Auf der Haut kross gebratener Lachs mit aromatischer Knoblauchbutter",
    },
    flavorAnchors: {
      en: "Crackling salmon skin, nutty butter & bright lemon",
      ru: "Хрустящая корочка, сливочный вкус и искра лимона",
      de: "Knusprige Lachshaut, Nussbutter & frische Zitrone",
    },
  },
  {
    id: "miso-glazed-tofu",
    preferredArchetype: "pan-sear",
    cuisineTag: "Japanese",
    flavorProfile: "soy-ginger",
    minFoodSlots: 2,
    requiredGroups: [
      { categories: ["plant_protein_searing"] },
      { keys: ["miso paste", "soy sauce"] },
    ],
    weightBonus: 17,
    titles: {
      en: "Crispy Miso-Glazed Skillet Tofu",
      ru: "Хрустящий тофу в глазури мисо и сои",
      de: "Knuspriger Miso-Tofu aus der Pfanne",
    },
    subtitles: {
      en: "Undisturbed blistered tofu cubes lacquered in savory umami glaze",
      ru: "Румяные кубики тофу в глянцевой пряной глазури умами",
      de: "Kross angebratene Tofuwürfel in glänzender Umami-Glasur",
    },
    flavorAnchors: {
      en: "Crisp tofu crust & deeply savory fermented glaze",
      ru: "Хрустящая корочка тофу и глубокий вкус умами",
      de: "Krosse Tofu-Kruste & würzige Umami-Glasur",
    },
  },
  {
    id: "carbonara-style-pasta",
    preferredArchetype: "toss",
    cuisineTag: "Italian",
    flavorProfile: "homestyle-savory",
    minFoodSlots: 3,
    requiredGroups: [
      { categories: ["boil_pasta"] },
      { categories: ["avian_egg"] },
      { keys: ["bacon", "parmesan"] },
    ],
    forbiddenPattern: /\bpassata|canned tomatoes|diced tomatoes\b/i,
    weightBonus: 20,
    titles: {
      en: "Skillet Carbonara-Style Pasta",
      ru: "Паста в стиле карбонара на сковороде",
      de: "Pfannen-Pasta nach Carbonara-Art",
    },
    subtitles: {
      en: "Al dente pasta emulsified with crisp cured bits, egg and sharp cheese",
      ru: "Паста аль денте в кремовой яично-сырной эмульсии с поджаристым беконом",
      de: "Al dente Pasta in cremiger Ei-Käse-Emulsion mit knusprigem Speck",
    },
    flavorAnchors: {
      en: "Velvety egg emulsion, salty crisp bacon & black pepper",
      ru: "Шелковистый яичный соус, хрустящий бекон и чёрный перец",
      de: "Samtige Ei-Emulsion, krosser Speck & schwarzer Pfeffer",
    },
  },
  {
    id: "pesto-skillet-pasta",
    preferredArchetype: "toss",
    cuisineTag: "Italian",
    flavorProfile: "herb-garlic",
    minFoodSlots: 2,
    requiredGroups: [
      { categories: ["boil_pasta", "quick_pasta_noodle"] },
      { keys: ["basil pesto"] },
    ],
    weightBonus: 17,
    titles: {
      en: "Vibrant Basil Pesto Pasta",
      ru: "Ароматная паста с базиликовым песто",
      de: "Aromatische Basilikum-Pesto-Pasta",
    },
    subtitles: {
      en: "Hot pasta emulsified off-heat with herbal basil pesto and cooking water",
      ru: "Горячая паста в шелковистом соусе песто с ароматными травами",
      de: "Warme Pasta mit duftendem Basilikum-Pesto samtig emulgiert",
    },
    flavorAnchors: {
      en: "Fresh sweet basil, nutty cheese & glossy emulsion",
      ru: "Свежий базилик, пармезан и глянцевый соус",
      de: "Frisches Basilikum, nussige Würze & seidiger Glanz",
    },
  },
  {
    id: "sesame-noodles",
    preferredArchetype: "toss",
    cuisineTag: "Asian",
    flavorProfile: "soy-ginger",
    minFoodSlots: 3,
    requiredGroups: [
      { keys: ["rice noodles", "udon noodles", "pasta & noodles"] },
      { keys: ["soy sauce"] },
      { keys: ["sesame oil", "toasted sesame oil", "tahini", "toasted sesame seeds"] },
    ],
    weightBonus: 18,
    titles: {
      en: "Savory Sesame-Soy Tossed Noodles",
      ru: "Пряная лапша с кунжутным маслом и соей",
      de: "Würzige Sesam-Soja-Nudeln",
    },
    subtitles: {
      en: "Springy noodles glazed with toasted sesame richness and umami soy",
      ru: "Упругая лапша в ароматной кунжутно-соевой заправке",
      de: "Zarte Nudeln in gerösteter Sesam-Soja-Glasur",
    },
    flavorAnchors: {
      en: "Nutty toasted sesame, deep soy & aromatic heat",
      ru: "Жареный кунжут, насыщенный соевый вкус и острота",
      de: "Gerösteter Sesam, tiefes Soja-Aroma & feine Schärfe",
    },
  },
  {
    id: "coconut-curry-braise",
    preferredArchetype: "braise",
    cuisineTag: "Thai",
    flavorProfile: "spiced-curry",
    minFoodSlots: 3,
    requiredGroups: [
      {
        categories: [
          "poultry_cutlet",
          "poultry_dark",
          "cooked_legume",
          "plant_protein_searing",
          "delicate_seafood",
        ],
      },
      { keys: ["coconut milk", "coconut cream"] },
      { keys: ["ginger", "fresh ginger", "garlic", "red chili flakes"] },
    ],
    weightBonus: 19,
    titles: {
      en: "Fragrant Coconut Spiced Curry Braise",
      ru: "Ароматное карри на кокосовом молоке",
      de: "Duftendes Kokos-Gewürz-Curry",
    },
    subtitles: {
      en: "Velvety coconut simmer infused with bloomed ginger and warming spices",
      ru: "Нежный пряный соус на кокосовом молоке с имбирём и чесноком",
      de: "Cremige Kokossauce mit duftendem Ingwer und warmen Gewürzen",
    },
    flavorAnchors: {
      en: "Lush sweet coconut, bright ginger & aromatic spice",
      ru: "Сливочный кокос, тёплый имбирь и специи",
      de: "Cremige Kokosmilch, frischer Ingwer & Gewürzwärme",
    },
  },
  {
    id: "tahini-harvest-bowl",
    preferredArchetype: "composed-bowl",
    cuisineTag: "Middle Eastern",
    flavorProfile: "herb-garlic",
    minFoodSlots: 3,
    requiredGroups: [
      { keys: ["quinoa", "rice", "jasmine rice", "cooked rice", "sweet potatoes", "sweet potato"] },
      { keys: ["chickpeas", "lentils", "black beans"] },
      { keys: ["tahini", "lemon"] },
    ],
    weightBonus: 18,
    titles: {
      en: "Warm Grain & Tahini Harvest Bowl",
      ru: "Тёплый боул с крупой и соусом тахини",
      de: "Warme Getreide-Tahini-Harvest-Bowl",
    },
    subtitles: {
      en: "Hearty grains and spiced legumes drizzled with silky lemon tahini",
      ru: "Сытный боул с нежной крупой, нутом и лимонно-кунжутной заправкой",
      de: "Nahrhafte Getreidebasis mit Hülsenfrüchten und Zitronen-Tahini",
    },
    flavorAnchors: {
      en: "Toasted nutty tahini, bright lemon & earthy grains",
      ru: "Ореховый вкус тахини, яркий лимон и сытные злаки",
      de: "Nussiges Tahini, helle Zitrone & kräftiges Korn",
    },
  },
  {
    id: "crispy-potato-egg-hash",
    preferredArchetype: "hash",
    cuisineTag: "American",
    flavorProfile: "homestyle-savory",
    minFoodSlots: 2,
    requiredGroups: [
      { categories: ["roasting_tuber"] },
      { categories: ["avian_egg", "cured_rendering_fat"] },
    ],
    forbiddenPattern: /\bpasta|rice|broth\b/i,
    weightBonus: 16,
    titles: {
      en: "Crispy Golden Potato & Egg Skillet Hash",
      ru: "Хрустящий картофельный хэш с яйцами на сковороде",
      de: "Knuspriges Kartoffel-Ei-Pfannen-Hash",
    },
    subtitles: {
      en: "Golden-crusted diced tubers crowned with softly set skillet eggs",
      ru: "Румяные хрустящие кубики картофеля с нежными яйцами сверху",
      de: "Goldbraun geröstete Kartoffelwürfel mit sanft gegarten Eiern",
    },
    flavorAnchors: {
      en: "Crunchy potato edges, smoky pan fond & silky egg",
      ru: "Хрустящий золотистый картофель и нежный желток",
      de: "Krosse Kartoffelecken & samtiges Ei",
    },
  },
  {
    id: "chorizo-sausage-potato-hash",
    preferredArchetype: "hash",
    cuisineTag: "Spanish",
    flavorProfile: "smoky-citrus",
    minFoodSlots: 3,
    requiredGroups: [
      { categories: ["roasting_tuber"] },
      { keys: ["sausages", "bacon", "ground beef"] },
      { keys: ["bell pepper", "bell peppers", "onion"] },
    ],
    weightBonus: 17,
    titles: {
      en: "Smoky Sausage & Potato Skillet Hash",
      ru: "Пряный картофельный хэш с колбасками и перцем",
      de: "Würziges Wurst-Kartoffel-Hash",
    },
    subtitles: {
      en: "Savory browned sausage drippings crisping golden potatoes and peppers",
      ru: "Подрумяненный картофель с ароматными колбасками и сладким перцем",
      de: "Krosse Kartoffelwürfel in würzigem Bratensaft mit Paprika",
    },
    flavorAnchors: {
      en: "Smoky spiced sausage fat & sweet charred peppers",
      ru: "Пряные колбаски, поджаристый картофель и сладкий перец",
      de: "Würzige Röstaromen, Paprikasüße & Krossheit",
    },
  },
  {
    id: "mushroom-cheese-omelet",
    preferredArchetype: "skillet-omelet",
    cuisineTag: "French",
    flavorProfile: "homestyle-savory",
    minFoodSlots: 2,
    requiredGroups: [
      { categories: ["avian_egg"] },
      { keys: ["mushrooms"] },
      { categories: ["melting_umami_cheese", "finishing_fat_emulsifier"] },
    ],
    forbiddenPattern: /\bpasta|rice|potatoes|chicken|beef\b/i,
    weightBonus: 18,
    titles: {
      en: "French-Style Mushroom & Cheese Omelet",
      ru: "Французский омлет с грибами и сыром",
      de: "Französisches Pilz-Käse-Omelett",
    },
    subtitles: {
      en: "Tender baveuse folded eggs cradling savory seared mushrooms and melted cheese",
      ru: "Нежный свёрнутый омлет с ароматными жареными грибами и сыром",
      de: "Zartes französisches Omelett mit gebratenen Pilzen und Käse",
    },
    flavorAnchors: {
      en: "Earthy mushroom umami, butter & tender curds",
      ru: "Грибной умами, сливочное масло и нежные яйца",
      de: "Erdiges Pilz-Umami, Butter & zarte Ei-Textur",
    },
  },
  {
    id: "spinach-feta-frittata",
    preferredArchetype: "frittata",
    cuisineTag: "Mediterranean",
    flavorProfile: "herb-garlic",
    minFoodSlots: 2,
    requiredGroups: [{ categories: ["avian_egg"] }, { keys: ["spinach", "feta"] }],
    forbiddenPattern: /\bpasta|rice|chicken|beef\b/i,
    weightBonus: 16,
    titles: {
      en: "Mediterranean Spinach & Feta Frittata",
      ru: "Средиземноморская фриттата со шпинатом и фетой",
      de: "Mediterrane Spinat-Feta-Frittata",
    },
    subtitles: {
      en: "Custardy open skillet eggs studded with wilted greens and salty feta",
      ru: "Пышная запечённая на сковороде фриттата со шпинатом и фетой",
      de: "Saftige Pfannen-Frittata mit geschmortem Spinat und cremigem Feta",
    },
    flavorAnchors: {
      en: "Briny feta pockets, tender spinach & custardy egg",
      ru: "Солоноватая фета, нежный шпинат и воздушная основа",
      de: "Salziger Feta, zarter Spinat & lockere Ei-Basis",
    },
  },
  {
    id: "pomodoro-basil-pasta",
    preferredArchetype: "toss",
    cuisineTag: "Italian",
    flavorProfile: "tomato-acidic",
    minFoodSlots: 2,
    requiredGroups: [
      { categories: ["boil_pasta"] },
      { keys: ["diced tomatoes", "canned tomatoes", "passata", "cherry tomatoes", "tomatoes"] },
    ],
    weightBonus: 16,
    titles: {
      en: "Silky Skillet Tomato Pomodoro Pasta",
      ru: "Паста Помодоро в томатном соусе",
      de: "Klassische Pasta al Pomodoro",
    },
    subtitles: {
      en: "Al dente pasta folded into bright simmered tomato-garlic sauce",
      ru: "Паста в насыщенном томатно-чесночном соусе с бархатной текстурой",
      de: "Al dente Pasta in samtiger, geschmorter Tomaten-Knoblauch-Sauce",
    },
    flavorAnchors: {
      en: "Sweet simmered tomatoes, garlic & starchy silk",
      ru: "Спелые томаты, чеснок и бархатный соус",
      de: "Süße Tomate, Knoblauch & samtige Bindung",
    },
  },
  {
    id: "garlic-shrimp-scampi",
    preferredArchetype: "toss",
    cuisineTag: "Italian",
    flavorProfile: "herb-garlic",
    minFoodSlots: 2,
    requiredGroups: [{ keys: ["shrimp"] }, { keys: ["garlic", "butter", "lemon"] }],
    weightBonus: 18,
    titles: {
      en: "Lemony Garlic Butter Shrimp Skillet",
      ru: "Креветки в чесночно-сливочном соусе с лимоном",
      de: "Zitronige Knoblauchbutter-Garnelen",
    },
    subtitles: {
      en: "Quick-seared sweet shrimp bathed in fragrant lemon-garlic butter sauce",
      ru: "Сочные креветки в ярком чесночно-лимонном сливочном соусе",
      de: "Kurz angebratene Garnelen in spritziger Knoblauch-Zitronenbutter",
    },
    flavorAnchors: {
      en: "Sweet shellfish snap, garlic butter & bright zest",
      ru: "Сладкие креветки, чесночное масло и свежий лимон",
      de: "Süße Garnelen, Knoblauchbutter & Zitronenzeste",
    },
  },
  {
    id: "steak-mushroom-skillet",
    preferredArchetype: "pan-sear",
    cuisineTag: "French",
    flavorProfile: "homestyle-savory",
    minFoodSlots: 2,
    requiredGroups: [
      { categories: ["whole_red_meat"] },
      { keys: ["mushrooms", "butter", "rosemary", "thyme", "garlic"] },
    ],
    weightBonus: 16,
    titles: {
      en: "Bistro Steak & Seared Mushroom Skillet",
      ru: "Стейк с обжаренными грибами по-бистро",
      de: "Bistro-Steak mit gebratenen Pilzen",
    },
    subtitles: {
      en: "Crusty seared steak rested alongside deeply browned mushrooms and pan jus",
      ru: "Сочный стейк с румяной корочкой и ароматными грибами в соусе",
      de: "Kross gebratenes Steak mit geschmorten Pilzen und kräftigem Bratensaft",
    },
    flavorAnchors: {
      en: "Maillard beef crust, savory mushroom & butter jus",
      ru: "Румяная корочка стейка, грибной аромат и масляный соус",
      de: "Kräftige Röstaromen, Pilz-Umami & Buttersaft",
    },
  },
  {
    id: "teriyaki-salmon-rice-bowl",
    preferredArchetype: "composed-bowl",
    cuisineTag: "Japanese",
    flavorProfile: "soy-ginger",
    minFoodSlots: 3,
    requiredGroups: [
      { categories: ["skin_on_fish"] },
      { keys: ["rice", "jasmine rice", "cooked rice"] },
      { keys: ["soy sauce", "honey", "ginger", "sesame oil", "avocado"] },
    ],
    weightBonus: 19,
    titles: {
      en: "Glazed Salmon & Rice Teriyaki Bowl",
      ru: "Боул с лососем терияки и рисом",
      de: "Teriyaki-Lachs-Reis-Bowl",
    },
    subtitles: {
      en: "Crispy glazed salmon over fluffy rice with savory-sweet soy notes",
      ru: "Хрустящий лосось на рассыпчатом рисе под глянцевой азиатской глазурью",
      de: "Knuspriger Lachs auf lockerem Reis mit würzig-süßer Sojaglasur",
    },
    flavorAnchors: {
      en: "Caramelized soy-salmon glaze & fluffy fragrant rice",
      ru: "Карамелизированный лосось, кунжут и ароматный рис",
      de: "Karamellisierte Lachsglasur & duftender Reis",
    },
  },
  {
    id: "halloumi-pita-wrap",
    preferredArchetype: "handheld-wrap",
    cuisineTag: "Mediterranean",
    flavorProfile: "herb-garlic",
    minFoodSlots: 2,
    requiredGroups: [
      { keys: ["halloumi"] },
      { keys: ["pita", "tortillas", "bread", "cucumber", "tomatoes"] },
    ],
    weightBonus: 18,
    titles: {
      en: "Golden Seared Halloumi Flatbread Wrap",
      ru: "Тёплый ролл с жареным халуми и овощами",
      de: "Goldbrauner Halloumi-Fladenbrot-Wrap",
    },
    subtitles: {
      en: "Squeaky golden halloumi folded into warm flatbread with crisp garden toppings",
      ru: "Поджаристый сыр халуми в тёплой пите со свежими хрустящими овощами",
      de: "Kross gebratener Halloumi im warmen Fladenbrot mit frischem Gemüse",
    },
    flavorAnchors: {
      en: "Crisp salty halloumi, warm bread & cool crunch",
      ru: "Золотистый солоноватый халуми и свежий хруст",
      de: "Salziger Grillkäse, warmes Brot & knackige Frische",
    },
  },
  {
    id: "caprese-skillet-melt",
    preferredArchetype: "handheld-wrap",
    cuisineTag: "Italian",
    flavorProfile: "herb-garlic",
    minFoodSlots: 2,
    requiredGroups: [
      { keys: ["bread", "crusty bread", "pita"] },
      { keys: ["mozzarella"] },
      { keys: ["tomatoes", "cherry tomatoes", "basil pesto"] },
    ],
    weightBonus: 18,
    titles: {
      en: "Crispy Caprese Mozzarella Melt",
      ru: "Хрустящий мелт Капрезе с моцареллой",
      de: "Knuspriger Caprese-Mozzarella-Melt",
    },
    subtitles: {
      en: "Golden pan-pressed bread layered with melted mozzarella and sweet tomato",
      ru: "Хрустящий поджаренный хлеб с тягучей моцареллой и спелыми томатами",
      de: "Kross gebratenes Brot mit schmelzendem Mozzarella und Tomate",
    },
    flavorAnchors: {
      en: "Toasted crust, milky mozzarella & bright basil",
      ru: "Хрустящая корочка, нежная моцарелла и томаты",
      de: "Krosse Kruste, zarter Mozzarella & Basilikum",
    },
  },
  {
    id: "potato-cheese-gratin",
    preferredArchetype: "baked-gratin",
    cuisineTag: "French",
    flavorProfile: "homestyle-savory",
    minFoodSlots: 3,
    requiredGroups: [
      { categories: ["roasting_tuber"] },
      { categories: ["creamy_cooking_base"] },
      { categories: ["melting_umami_cheese"] },
    ],
    weightBonus: 20,
    titles: {
      en: "Creamy Bubbling Potato Gratin",
      ru: "Сливочный картофельный гратен с сырной корочкой",
      de: "Cremiges Kartoffelgratin mit Käsekruste",
    },
    subtitles: {
      en: "Silky sliced potatoes simmered in garlic cream under a golden cheese crust",
      ru: "Нежный картофель в чесночных сливках под румяной запечённой сырной корочкой",
      de: "Zarte Kartoffeln in Knoblauchrahm unter goldener, blubbernder Käsekruste",
    },
    flavorAnchors: {
      en: "Blistered golden cheese crust & velvety potato",
      ru: "Запечённая сырная корочка и нежный сливочный картофель",
      de: "Goldbraune Käsekruste & samtige Kartoffel",
    },
  },
  {
    id: "savory-beef-cottage-bake",
    preferredArchetype: "baked-gratin",
    cuisineTag: "British Comfort",
    flavorProfile: "homestyle-savory",
    minFoodSlots: 3,
    requiredGroups: [
      { keys: ["ground beef", "beef"] },
      { keys: ["potatoes", "sweet potatoes"] },
      { keys: ["onion", "carrots", "green peas", "diced tomatoes", "tomato paste", "broth"] },
    ],
    weightBonus: 18,
    titles: {
      en: "Savory Beef & Golden Potato Bake",
      ru: "Сытная запеканка с фаршем и картофелем",
      de: "Herzhafter Rinder-Kartoffel-Auflauf",
    },
    subtitles: {
      en: "Deeply browned meat ragout baked under a golden potato topping",
      ru: "Насыщенное мясное рагу под румяной картофельной корочкой",
      de: "Kräftiges Fleischragout unter goldbraun gebackener Kartoffelschicht",
    },
    flavorAnchors: {
      en: "Savory fond ragout & crisp golden top",
      ru: "Насыщенный мясной соус и запечённый картофель",
      de: "Herzhaftes Ragout & knusprige Decke",
    },
  },
  {
    id: "baked-mac-cheddar-gratin",
    preferredArchetype: "baked-gratin",
    cuisineTag: "American",
    flavorProfile: "homestyle-savory",
    minFoodSlots: 3,
    requiredGroups: [
      { categories: ["boil_pasta"] },
      { keys: ["cheddar", "mozzarella", "cheese", "parmesan"] },
      { keys: ["milk", "heavy cream"] },
    ],
    weightBonus: 18,
    titles: {
      en: "Bubbling Skillet Mac & Cheese Bake",
      ru: "Запечённая паста мак-энд-чиз с хрустящей корочкой",
      de: "Überbackene Käse-Makkaroni (Mac & Cheese)",
    },
    subtitles: {
      en: "Silky cheddar cheese sauce hugging tender pasta under a golden crust",
      ru: "Паста в густом тягучем сырном соусе, запечённая до румяных пузырьков",
      de: "Cremige Käsesauce mit zarten Nudeln unter kross gebackener Haube",
    },
    flavorAnchors: {
      en: "Sharp melted cheddar & toasted golden edges",
      ru: "Тягучий чеддер и румяная сырная корочка",
      de: "Würziger Cheddar & goldene Backränder",
    },
  },
  {
    id: "miso-ginger-broth-bowl",
    preferredArchetype: "broth",
    cuisineTag: "Japanese",
    flavorProfile: "soy-ginger",
    minFoodSlots: 3,
    requiredGroups: [
      { keys: ["miso paste", "broth", "chicken broth"] },
      { keys: ["tofu", "firm tofu", "udon noodles", "rice noodles", "bok choy"] },
      { keys: ["ginger", "fresh ginger", "garlic", "green onions", "scallions"] },
    ],
    weightBonus: 19,
    titles: {
      en: "Restorative Miso-Ginger Noodle Broth",
      ru: "Ароматный бульон мисо-имбирь с лапшой или тофу",
      de: "Aromatische Miso-Ingwer-Brühe",
    },
    subtitles: {
      en: "Fragrant simmered umami broth brimming with ginger warmth and tender bites",
      ru: "Прозрачный пряный бульон с тёплым имбирём и насыщенным вкусом мисо",
      de: "Duftende Umami-Brühe mit frischem Ingwer und zarter Einlage",
    },
    flavorAnchors: {
      en: "Clean savory miso, bright ginger & comforting warmth",
      ru: "Чистый вкус мисо, тёплый имбирь и лёгкий бульон",
      de: "Klares Miso-Umami, wärmender Ingwer & Leichtigkeit",
    },
  },
  {
    id: "chicken-noodle-soup-bowl",
    preferredArchetype: "broth",
    cuisineTag: "Homestyle",
    flavorProfile: "herb-garlic",
    minFoodSlots: 3,
    requiredGroups: [
      { categories: ["poultry_cutlet", "poultry_dark", "ready_cooked_meat"] },
      { keys: ["broth", "chicken broth"] },
      { categories: ["boil_pasta", "quick_pasta_noodle", "dense_root_veg"] },
    ],
    weightBonus: 18,
    titles: {
      en: "Golden Chicken & Noodle Broth Bowl",
      ru: "Золотистый куриный суп-бульон с лапшой",
      de: "Goldene Hühnerbrühe mit Nudeln",
    },
    subtitles: {
      en: "Aromatic simmered poultry broth with tender chicken, noodles and sweet vegetables",
      ru: "Душистый наваристый бульон с нежной курицей, лапшой и сладкой морковью",
      de: "Kräftige Hühnerbrühe mit zartem Geflügel, Nudeln und Gemüse",
    },
    flavorAnchors: {
      en: "Clear golden chicken broth & tender noodles",
      ru: "Золотистый куриный бульон и нежная лапша",
      de: "Klare Hühnerbrühe & zarte Suppennudeln",
    },
  },
  {
    id: "hearty-lentil-tomato-stew",
    preferredArchetype: "braise",
    cuisineTag: "Mediterranean",
    flavorProfile: "tomato-acidic",
    minFoodSlots: 3,
    requiredGroups: [
      { keys: ["lentils"] },
      { keys: ["diced tomatoes", "canned tomatoes", "passata", "broth"] },
      { keys: ["onion", "carrots", "garlic", "spinach"] },
    ],
    weightBonus: 18,
    titles: {
      en: "Hearty Mediterranean Lentil & Tomato Stew",
      ru: "Сытное рагу из чечевицы в томатном соусе",
      de: "Herzhafter Linsen-Tomaten-Eintopf",
    },
    subtitles: {
      en: "Velvety braised lentils steeped in aromatic sofrito and sweet tomatoes",
      ru: "Густая пряная похлёбка с нежной чечевицей, морковью и томатами",
      de: "Samtig geschmorte Linsen mit Wurzelgemüse in kräftiger Tomatenbasis",
    },
    flavorAnchors: {
      en: "Earthy tender lentils, soffritto & bright tomato",
      ru: "Насыщенная чечевица, сладкие овощи и томатная кислинка",
      de: "Erdige Linsen, Röstgemüse & fruchtige Tomate",
    },
  },
  {
    id: "buckwheat-mushroom-skillet",
    preferredArchetype: "braise",
    cuisineTag: "Eastern European",
    flavorProfile: "homestyle-savory",
    minFoodSlots: 2,
    requiredGroups: [{ keys: ["buckwheat"] }, { keys: ["mushrooms", "onion", "butter"] }],
    weightBonus: 19,
    titles: {
      en: "Roasted Buckwheat & Mushroom Merchant Skillet",
      ru: "Гречка с томлёными грибами и луком (купеческая)",
      de: "Herzhafte Buchweizen-Pilz-Pfanne",
    },
    subtitles: {
      en: "Nutty fluffy buckwheat infused with deeply browned mushrooms and butter",
      ru: "Рассыпчатая ореховая гречка с ароматными обжаренными грибами и луком",
      de: "Nussiger Buchweizen mit kräftig gebratenen Pilzen und Butter",
    },
    flavorAnchors: {
      en: "Toasted buckwheat aroma & deep mushroom savoriness",
      ru: "Ореховый аромат гречки, грибы и сладкий лук",
      de: "Gerösteter Buchweizen & tiefes Pilzaroma",
    },
  },
  {
    id: "beef-broccoli-stirfry",
    preferredArchetype: "toss",
    cuisineTag: "Asian",
    flavorProfile: "soy-ginger",
    minFoodSlots: 3,
    requiredGroups: [
      { categories: ["whole_red_meat", "ground_meat"] },
      { keys: ["broccoli"] },
      { keys: ["soy sauce", "garlic", "ginger", "sesame oil"] },
    ],
    weightBonus: 18,
    titles: {
      en: "Glossy Beef & Broccoli Wok Stir-Fry",
      ru: "Вок с говядиной и брокколи в соевом соусе",
      de: "Rindfleisch-Brokkoli-Pfanne (Stir-Fry)",
    },
    subtitles: {
      en: "Crisp-tender emerald broccoli florets tossed with seared beef in shiny soy glaze",
      ru: "Румяная говядина и хрустящие соцветия брокколи в глянцевом соусе умами",
      de: "Saftiges Rindfleisch mit knackigem Brokkoli in glänzender Soja-Glasur",
    },
    flavorAnchors: {
      en: "Savory browned beef, crisp broccoli & ginger-soy sheen",
      ru: "Обжаренная говядина, свежая брокколи и имбирно-соевая глазурь",
      de: "Kräftige Röstaromen, knackiger Brokkoli & Soja-Glanz",
    },
  },
  {
    id: "sweet-potato-black-bean-tacos",
    preferredArchetype: "handheld-wrap",
    cuisineTag: "Mexican",
    flavorProfile: "smoky-citrus",
    minFoodSlots: 3,
    requiredGroups: [
      { keys: ["sweet potatoes", "sweet potato"] },
      { keys: ["black beans", "canned black beans"] },
      { keys: ["tortillas"] },
    ],
    weightBonus: 19,
    titles: {
      en: "Charred Sweet Potato & Black Bean Tacos",
      ru: "Пряные тако с бататом и чёрной фасолью",
      de: "Süßkartoffel-Schwarze-Bohnen-Tacos",
    },
    subtitles: {
      en: "Caramelized sweet potato cubes and spiced black beans folded in warm tortillas",
      ru: "Карамелизованный батат с чёрной фасолью в поджаренных лепёшках",
      de: "Karamellisierte Süßkartoffel und würzige Bohnen im warmen Tortillafladen",
    },
    flavorAnchors: {
      en: "Sweet roasted tuber, earthy bean & toasted corn tortilla",
      ru: "Сладкий батат, пряная фасоль и тёплая тортилья",
      de: "Süße Röstkartoffel, Bohnen & krosser Fladen",
    },
  },
  {
    id: "garlic-broccoli-tofu-stirfry",
    preferredArchetype: "toss",
    cuisineTag: "Asian",
    flavorProfile: "soy-ginger",
    minFoodSlots: 3,
    requiredGroups: [
      { categories: ["plant_protein_searing"] },
      { keys: ["broccoli", "bok choy"] },
      { keys: ["soy sauce", "garlic"] },
    ],
    weightBonus: 17,
    titles: {
      en: "Crispy Tofu & Crisp-Tender Greens Stir-Fry",
      ru: "Хрустящий тофу с зелёными овощами в стиле вок",
      de: "Knusprige Tofu-Gemüse-Wok-Pfanne",
    },
    subtitles: {
      en: "Golden crusted tofu and vibrant greens glazed in savory garlic soy",
      ru: "Золотистый тофу с хрустящей капустой или брокколи в чесночном соевом соусе",
      de: "Krosser Tofu und knackiges grünes Gemüse in Knoblauch-Sojasauce",
    },
    flavorAnchors: {
      en: "Blistered tofu crunch, crisp greens & fragrant garlic soy",
      ru: "Хрустящий тофу, яркая зелень и чесночно-соевый соус",
      de: "Krosser Tofu, grüne Frische & Knoblauch-Soja",
    },
  },
  {
    id: "sausage-pepper-skillet",
    preferredArchetype: "pan-sear",
    cuisineTag: "Rustic European",
    flavorProfile: "homestyle-savory",
    minFoodSlots: 2,
    requiredGroups: [{ keys: ["sausages"] }, { keys: ["bell pepper", "bell peppers", "onion"] }],
    weightBonus: 16,
    titles: {
      en: "Blistered Sausage, Peppers & Onion Skillet",
      ru: "Румяные колбаски со сладким перцем и луком",
      de: "Würstchen-Paprika-Zwiebel-Pfanne",
    },
    subtitles: {
      en: "Browned savory sausages paired with sweet blistered bell peppers and onion",
      ru: "Сочные поджаристые колбаски с карамелизованным перцем и луком",
      de: "Kross gebratene Würstchen mit süßer gerösteter Paprika und Zwiebeln",
    },
    flavorAnchors: {
      en: "Savory sausage browning & sweet roasted peppers",
      ru: "Пряные колбаски и сладкий обжаренный перец",
      de: "Würzige Röstaromen & süße Pfannen-Paprika",
    },
  },
  {
    id: "banana-oat-porridge",
    preferredArchetype: "braise",
    cuisineTag: "Homestyle",
    flavorProfile: "homestyle-savory",
    minFoodSlots: 2,
    requiredGroups: [{ categories: ["oat_porridge"] }, { categories: ["sweet_fruit"] }],
    forbiddenPattern: /\bgarlic|onion|chicken|beef|soy sauce\b/i,
    weightBonus: 20,
    titles: {
      en: "Creamy Warm Banana & Oat Skillet Porridge",
      ru: "Нежная овсяная каша с тёплым бананом",
      de: "Cremiger warmer Bananen-Haferbrei",
    },
    subtitles: {
      en: "Velvety simmered oats sweetened naturally with softened caramelized banana",
      ru: "Бархатная овсянка со сладким томлёным бананом без лишних добавок",
      de: "Samtig gekochte Haferflocken mit weich geschmorter Banane",
    },
    flavorAnchors: {
      en: "Naturally sweet caramelized fruit & creamy oats",
      ru: "Сладкий тёплый банан и нежная овсянка",
      de: "Natürliche Fruchtsüße & cremige Haferbasis",
    },
  },
];

const MOTIF_MAP = new Map<string, CulinaryMotif>(CULINARY_MOTIFS.map((m) => [m.id, m]));

export function getMotifById(id?: string): CulinaryMotif | undefined {
  if (!id) return undefined;
  return MOTIF_MAP.get(id);
}

/**
 * Matches curated Culinary Classics against active pantry slots.
 * Enforces `minFoodSlots >= 2` on real non-staple components so sparse single-item
 * tests remain strictly under deterministic technique names.
 */
export function matchCulinaryMotifs(
  foodSlots: PantrySlotItem[],
  options?: {
    excludeTitles?: string[];
    cuisineFilter?: string;
    preferredArchetype?: DishArchetype;
  },
): MotifMatchResult[] {
  const metas = precomputeSlotMetas(foodSlots);
  const substantiveCount = metas.reduce((n, m) => (m.isSubstantive ? n + 1 : n), 0);
  if (substantiveCount < 2) return [];

  const allText = metas.map((m) => `${m.nameLower} ${m.canonical}`).join(" ");
  const excludedLower = new Set(
    (options?.excludeTitles || []).map((t) => t.toLowerCase().trim()).filter(Boolean),
  );
  const cLower = (options?.cuisineFilter || "").toLowerCase().trim();

  const matches: MotifMatchResult[] = [];
  for (const motif of CULINARY_MOTIFS) {
    if (substantiveCount < motif.minFoodSlots) continue;
    if (motif.forbiddenPattern && motif.forbiddenPattern.test(allText)) continue;

    // Exclude already-shown motif titles (across EN/RU/DE)
    const motifTitleVariants = [
      motif.titles.en.toLowerCase(),
      motif.titles.ru.toLowerCase(),
      motif.titles.de.toLowerCase(),
    ];
    if (motifTitleVariants.some((tv) => excludedLower.has(tv))) {
      continue;
    }

    const allGroupsMatched = motif.requiredGroups.every((g) =>
      metas.some((m) => matchesGroup(m, g)),
    );
    if (!allGroupsMatched) continue;

    let score = 40 + (motif.weightBonus ?? 12) + motif.requiredGroups.length * 8;
    if (
      cLower &&
      cLower !== "any / auto" &&
      cLower !== "auto" &&
      motif.cuisineTag.toLowerCase().includes(cLower)
    ) {
      score += 22;
    }
    if (options?.preferredArchetype && motif.preferredArchetype === options.preferredArchetype) {
      score += 18;
    }
    matches.push({ motif, score });
  }

  matches.sort((a, b) => b.score - a.score);
  return matches;
}
