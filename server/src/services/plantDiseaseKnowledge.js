import { readFileSync } from 'node:fs';

// The 76 labels come straight from the class mapping shipped with the leaf
// model so the Node API and the Python sidecar can never drift apart.
const LABELS_URL = new URL('../../../plant-disease/class_labels.json', import.meta.url);

function loadLabels() {
  const raw = JSON.parse(readFileSync(LABELS_URL, 'utf8'));
  return Object.keys(raw)
    .sort((a, b) => Number(a) - Number(b))
    .map((key) => {
      const label = raw[key];
      if (typeof label !== 'string' || !label.includes('___')) {
        throw new Error('plant-disease/class_labels.json contains an invalid label.');
      }
      return label;
    });
}

export const PLANT_DISEASE_LABELS = Object.freeze(loadLabels());

export const PLANT_CROP_LABELS = Object.freeze({
  Apple: 'Apple',
  Bell_Pepper: 'Bell Pepper',
  Blueberry: 'Blueberry',
  Cherry: 'Cherry',
  Cotton: 'Cotton',
  Grape: 'Grape',
  Maize: 'Maize',
  Orange: 'Orange',
  Peach: 'Peach',
  Potato: 'Potato',
  Raspberry: 'Raspberry',
  Rice: 'Rice',
  Soybean: 'Soybean',
  Squash: 'Squash',
  Strawberry: 'Strawberry',
  Sugarcane: 'Sugarcane',
  Tomato: 'Tomato',
  Wheat: 'Wheat',
});

export const PLANT_CROPS = Object.freeze([...new Set(
  PLANT_DISEASE_LABELS.map((label) => PLANT_CROP_LABELS[label.split('___')[0]]).filter(Boolean),
)]);

const CONDITION_OVERRIDES = {
  Citrus_Greening: 'Citrus Greening (HLB)',
  Esca_Black_Measles: 'Esca (Black Measles)',
};

function conditionLabel(conditionKey) {
  if (CONDITION_OVERRIDES[conditionKey]) return CONDITION_OVERRIDES[conditionKey];
  return conditionKey
    .split('_')
    .map((word) => (word ? `${word[0].toUpperCase()}${word.slice(1).toLowerCase()}` : word))
    .join(' ');
}

const CONSULT = 'Confirm any chemical treatment, product choice and dose with a local agriculture officer.';

function guide(conditionType, summary, symptoms, spread, management) {
  return Object.freeze({
    conditionType,
    summary,
    symptoms: Object.freeze(symptoms),
    spread,
    management: Object.freeze([...management, CONSULT]),
  });
}

function healthy(crop, scoutingTip = 'Check leaf undersides for early pests and remove volunteers or badly damaged plants nearby.') {
  return {
    conditionType: 'Healthy leaf',
    summary: `No disease or pest damage signature was detected on this ${crop} leaf.`,
    symptoms: [
      'Even colour and firm tissue without spreading spots, blight, mildew or wilting',
      'No obvious curling, yellowing, holes or insect feeding damage',
    ],
    spread: 'A healthy leaf is not a source of infection, but nearby plants can still carry early symptoms that are easy to miss.',
    management: [
      `Keep scouting ${crop} plants at least weekly, especially after rain or irrigation.`,
      'Maintain balanced nutrition, good spacing and weed control to reduce plant stress.',
      scoutingTip,
      'Scan again if you notice spots, curling, discoloration or insects.',
    ],
  };
}

function powderyMildew(crop, extra = '') {
  return guide(
    'Fungal disease',
    `Powdery mildew is a fungal disease that coats ${crop} leaves with a white, flour-like growth.`,
    ['White to grey powdery patches on the upper leaf surface', 'Yellowing or browning of tissue under heavy patches', 'Young leaves may curl or stop growing'],
    `Spores spread by wind and splash in mild, humid weather with warm days and cool nights${extra ? `; ${extra}` : ''}.`,
    [
      'Prune or stake for better airflow and avoid excess nitrogen.',
      'Remove badly affected leaves and clear crop debris after harvest.',
      'Choose resistant varieties where locally available and water at the base.',
    ],
  );
}

const GUIDES = {
  // ------------------------------------------------------------------ Apple
  'Apple___Apple_Scab': guide(
    'Fungal disease',
    'Apple scab is a fungal disease that blemishes leaves and fruit with dark, velvety spots.',
    ['Olive-green to black velvety spots on leaves', 'Spots with feathery edges that later turn brown', 'Dark scabby corky patches on fruit'],
    'The fungus overwinters in fallen leaves and spreads by rain splash during cool, wet spring weather.',
    [
      'Prune for open airflow and rake up fallen leaves at the end of the season.',
      'Avoid overhead irrigation and keep foliage wet for shorter periods.',
      'Choose scab-resistant apple varieties suited to your region.',
    ],
  ),
  'Apple___Black_Rot': guide(
    'Fungal disease',
    'Black rot is a fungal disease that causes leaf spots, branch cankers and fruit rot in apple.',
    ['Purple-brown leaf spots with pale centres', 'Dark sunken rot on fruit with concentric rings', 'Rough black cankers on branches or spurs'],
    'Spores spread by rain and wind from mummified fruit, cankers and dead wood left on the tree or ground.',
    [
      'Prune out dead wood and cankers, and remove mummified fruit from the tree.',
      'Clear fallen fruit and prunings away from the orchard.',
      'Clean pruning tools between trees and keep trees vigorous.',
    ],
  ),
  'Apple___Cedar_Apple_Rust': guide(
    'Fungal disease',
    'Cedar apple rust is a fungal disease that alternates between apple trees and nearby junipers or cedars.',
    ['Bright yellow-orange spots on the upper leaf surface', 'Orange rust-like spots with pale fringes underneath', 'Yellowing and early leaf drop in severe cases'],
    'Spores are carried by wind from galls on nearby juniper or cedar hosts during wet spring weather.',
    [
      'Check for and remove galled juniper or cedar hosts near the orchard where practical.',
      'Prune apple trees for open airflow and choose resistant varieties.',
      'Watch new growth after spring rain so early spots are caught quickly.',
    ],
  ),
  'Apple___Healthy': healthy('apple', 'Check leaf undersides and fruit for early scab or rust spots, and remove fallen fruit.'),

  // ------------------------------------------------------------ Bell pepper
  'Bell_Pepper___Bacterial_Spot': guide(
    'Bacterial disease',
    'Bacterial spot is a bacterial leaf and fruit disease that thrives in warm, wet weather.',
    ['Small water-soaked spots that turn dark brown with yellow halos', 'Leaves may turn yellow and drop early', 'Rough, raised scabby spots on fruit'],
    'Bacteria spread by splashing rain, overhead irrigation, contaminated seed and hands or tools moved between wet plants.',
    [
      'Use disease-free seed and rotate away from peppers and tomatoes for at least two seasons.',
      'Water at the base and avoid working in the field while leaves are wet.',
      'Remove severely affected plants and clear crop debris after harvest.',
    ],
  ),
  'Bell_Pepper___Healthy': healthy('bell pepper', 'Inspect leaf undersides for mites or aphids and keep fruit off wet soil.'),

  // --------------------------------------------------------------- Blueberry
  'Blueberry___Healthy': healthy('blueberry', 'Check new shoots for aphids or leaf spots and keep mulch and irrigation steady.'),
  'Cherry___Healthy': healthy('cherry', 'Inspect leaf undersides for aphids and watch for sudden wilting on new shoots.'),

  // ------------------------------------------------------------------ Cherry
  'Cherry___Powdery_Mildew': powderyMildew('cherry', 'crowded, shaded canopies stay humid for longer'),

  // ------------------------------------------------------------------ Cotton
  'Cotton___American_Bollworm': guide(
    'Insect pest',
    'American bollworm larvae feed on cotton squares, flowers and bolls, causing yield loss.',
    ['Round holes bored into squares and young bolls', 'Chewed flowers and damaged bolls with frass', 'Green to brown caterpillars found inside fruiting parts'],
    'Moths lay eggs on cotton plants and the caterpillars move between squares and bolls; late-season populations build quickly in warm weather.',
    [
      'Scout squares, flowers and bolls twice a week and count larvae before acting.',
      'Use pheromone traps and hand-pick larvae where practical; conserve natural enemies.',
      'Avoid excess nitrogen and destroy crop residue after harvest to break the cycle.',
    ],
  ),
  'Cotton___Anthracnose': guide(
    'Fungal disease',
    'Cotton anthracnose is a fungal disease that causes dark lesions on leaves, stems and bolls.',
    ['Small dark sunken spots on leaves and stems', 'Water-soaked boll lesions that turn brown-black and rot', 'Seedlings may show damping-off or stem cankers'],
    'The fungus survives on seed and crop residue and spreads by rain splash in warm, humid weather.',
    [
      'Sow clean, treated seed from a reliable source and rotate with non-host crops.',
      'Avoid overhead irrigation and remove infected crop residue after harvest.',
      'Space plants for airflow and avoid excess nitrogen that pushes soft growth.',
    ],
  ),
  'Cotton___Aphid': guide(
    'Insect pest',
    'Aphids are sap-sucking insects that cluster on cotton shoots and leaf undersides and weaken the plant.',
    ['Small green or dark aphids in dense colonies on shoot tips and leaf undersides', 'Curled, sticky leaves with sooty mould', 'Stunted growth and yellowing in heavy infestations'],
    'Aphids multiply quickly in mild weather and spread on wind, infested seedlings and farm equipment.',
    [
      'Inspect shoot tips and leaf undersides weekly and check for ladybirds and parasitic wasps.',
      'Avoid excess nitrogen and remove weeds that harbour aphids around the field.',
      'Prune or remove hotspots early and let natural enemies build up before considering control.',
    ],
  ),
  'Cotton___Bacterial_Blight': guide(
    'Bacterial disease',
    'Bacterial blight is a bacterial disease of cotton that causes angular leaf spots and black arm lesions.',
    ['Angular water-soaked spots that turn brown on leaves', 'Black elongated lesions on stems and branches', 'Sudden wilting or dropping of leaves in severe cases'],
    'Bacteria survive on seed and crop residue and spread by rain splash, irrigation and tools moved through wet fields.',
    [
      'Use certified clean seed and rotate cotton with non-host crops.',
      'Avoid working or irrigating overhead while the canopy is wet.',
      'Remove infected residue after harvest and keep field drainage open.',
    ],
  ),
  'Cotton___Bollworm': guide(
    'Insect pest',
    'Bollworm larvae feed on squares, flowers and bolls and can move quickly through a cotton field.',
    ['Chewed squares, flowers and bored bolls', 'Caterpillars found near damaged fruiting parts', 'Frass and shed leaves around feeding sites'],
    'Moths lay eggs on growing cotton and successive generations overlap in warm weather, so populations can build rapidly.',
    [
      'Scout fruiting branches regularly and record larvae and damaged squares.',
      'Hand-pick larvae on small plots and conserve natural predators and parasitoids.',
      'Avoid late nitrogen applications and destroy stalks and residue after the final pick.',
    ],
  ),
  'Cotton___Healthy': healthy('cotton', 'Check squares, flowers and leaf undersides for bollworm eggs, aphids or whiteflies.'),

  'Cotton___Leaf_Curl': guide(
    'Viral disease',
    'Cotton leaf curl is a viral disease spread by whiteflies that distorts leaves and stunts plants.',
    ['Upward or downward curling of leaf edges', 'Thickened veins and cup-shaped leaves', 'Stunted plants with few bolls in severe cases'],
    'The virus is carried by whiteflies and can also move in infected planting material; dry, warm weather favours whitefly build-up.',
    [
      'Use tolerant or resistant varieties recommended for your region.',
      'Monitor whiteflies on leaf undersides and manage weed hosts around the field.',
      'Rogue out badly infected plants early and avoid taking seed or cuttings from them.',
    ],
  ),
  'Cotton___Mealy_Bug': guide(
    'Insect pest',
    'Mealy bugs are sap-sucking insects that form white waxy clusters on cotton stems and leaf joints.',
    ['White cottony masses in leaf axils and on stems', 'Stunted, yellowing plants with sticky honeydew', 'Sooty mould and ants moving along stems'],
    'Mealy bugs spread with infested seedlings, machinery and plant material, and ants protect them from predators.',
    [
      'Inspect seedlings and field edges for white waxy clusters before planting.',
      'Remove weeds and manage ant trails that protect mealy bug colonies.',
      'Prune out localised hotspots and conserve ladybirds and other natural enemies.',
    ],
  ),
  'Cotton___Pink_Bollworm': guide(
    'Insect pest',
    'Pink bollworm larvae bore into cotton bolls and feed on developing seed and lint.',
    ['Small entry holes on bolls, often with rosette-shaped flowers', 'Pinkish caterpillars inside damaged bolls', 'Hardened, undeveloped locules when bolls open'],
    'The pest carries over in crop residue and soil, and moths lay eggs on bolls through the season.',
    [
      'Plant timely and destroy cotton stalks and residue soon after harvest.',
      'Use pheromone traps to track moth activity and inspect bolls for entry holes.',
      'Avoid extending the crop season and conserve natural enemies where possible.',
    ],
  ),
  'Cotton___Red_Cotton_Bug': guide(
    'Insect pest',
    'Red cotton bugs are sap-sucking insects that gather on bolls and stain lint.',
    ['Bright red bugs clustered on bolls and shoots', 'Stained or darkened lint and shrivelled seed', 'Yellowing and sap loss on young growth'],
    'Bugs move in from weeds and alternate hosts and gather on cotton as bolls mature.',
    [
      'Keep field margins and nearby weeds clear of alternate hosts.',
      'Check bolls and shoots in the morning and remove bugs by hand or net on small plots.',
      'Avoid excess nitrogen and harvest timely so bugs do not build on mature bolls.',
    ],
  ),
  'Cotton___Thrips': guide(
    'Insect pest',
    'Thrips are tiny rasping insects that scar cotton leaves and stunt young seedlings.',
    ['Silvery patches and small dark specks on leaves', 'Leaf edges curling upward and ragged tips', 'Stunted seedlings with delayed growth'],
    'Thrips thrive in dry weather and move on wind from weeds and nearby crops onto young cotton.',
    [
      'Inspect seedlings twice a week, especially in dry weather, and look for curled leaves.',
      'Keep weeds down and avoid planting next to older infested cotton or onion fields.',
      'Conserve predatory mites and bugs; avoid unnecessary early sprays that disrupt them.',
    ],
  ),
  'Cotton___Whitefly': guide(
    'Insect pest',
    'Whiteflies are sap-sucking insects that weaken cotton and can carry leaf curl virus.',
    ['Tiny white winged insects on leaf undersides', 'Yellowing leaves with sticky honeydew and sooty mould', 'Heavy build-up in dry, warm weather'],
    'Whiteflies spread on wind and infested seedlings; they multiply quickly in warm weather and on succulent growth.',
    [
      'Monitor leaf undersides weekly and use yellow sticky traps around field edges.',
      'Avoid excess nitrogen and remove weed hosts around the field.',
      'Conserve natural parasitoids and avoid broad-spectrum sprays that trigger outbreaks.',
    ],
  ),
  'Cotton___Wilt': guide(
    'Fungal disease',
    'Cotton wilt is a soil-borne wilt complex that blocks water movement in the plant.',
    ['Yellowing and wilting of leaves, often starting on one side', 'Brown discoloration inside the lower stem', 'Stunted plants that wilt even when soil is moist'],
    'Wilt fungi survive in soil and crop residue and favour stressed plants, root damage and waterlogged or nematode-affected fields.',
    [
      'Choose wilt-tolerant varieties recommended for fields with a history of wilt.',
      'Rotate with non-host crops and use clean seed in well-drained fields.',
      'Remove wilted plants with roots and avoid moving infested soil on tools.',
    ],
  ),

  // ------------------------------------------------------------------- Grape
  'Grape___Black_Rot': guide(
    'Fungal disease',
    'Grape black rot is a fungal disease that spots leaves and shrivels developing berries.',
    ['Small tan leaf spots with dark margins', 'Berries that turn brown, shrivel and become hard black mummies', 'Black pimple-like spots on infected berries'],
    'The fungus overwinters in mummified berries and infected canes and spreads by rain splash in warm, humid weather.',
    [
      'Remove mummified berries and prune out infected canes during dormant pruning.',
      'Train the canopy for open airflow and keep foliage dry where possible.',
      'Remove fallen leaves and fruit from the vineyard floor.',
    ],
  ),
  'Grape___Esca_Black_Measles': guide(
    'Fungal disease',
    'Esca is a wood and foliar disease of grapevines that causes tiger-stripe leaf patterns and vine decline.',
    ['Interveinal yellowing or browning with a tiger-stripe pattern', 'Leaf edges drying and curling late in the season', 'Slow decline, dieback or dark streaking in the wood'],
    'Wood-inhabiting fungi enter through pruning wounds and spread slowly inside the vine; symptoms worsen under vine stress.',
    [
      'Prune affected wood back to healthy growth and clean tools between vines.',
      'Avoid large pruning wounds and protect cuts where local practice recommends it.',
      'Reduce vine stress with balanced water and nutrition; remove dead vines carefully.',
    ],
  ),
  'Grape___Healthy': healthy('grape', 'Check leaf undersides for mildew and look under the canopy for shrivelled berries.'),

  'Grape___Leaf_Blight': guide(
    'Fungal disease',
    'Grape leaf blight is a fungal disease that causes irregular brown leaf lesions and early leaf drop.',
    ['Irregular brown patches on leaf margins or between veins', 'Lesions enlarging and dry leaves curling', 'Premature defoliation that weakens the vine'],
    'Spores spread by rain splash and wind in warm, humid weather and survive on fallen leaves and infected canes.',
    [
      'Open the canopy for airflow and avoid overhead watering.',
      'Collect and remove fallen leaves and prunings from the vineyard.',
      'Keep vines balanced with steady nutrition and avoid excess soft growth.',
    ],
  ),

  // ------------------------------------------------------------------- Maize
  'Maize___Armyworm': guide(
    'Insect pest',
    'Armyworm larvae chew maize leaves and can strip whole whorls quickly.',
    ['Ragged holes and torn leaf edges', 'Caterpillars hiding in the whorl or under leaf sheaths', 'Bare patches in young fields with larvae marching to neighbours'],
    'Moths lay egg masses on leaves; young larvae feed together and older larvae march to nearby plants, especially in humid weather.',
    [
      'Scout the whorl and leaf undersides early in the morning and look for egg masses.',
      'Hand-collect larvae on small plots and conserve predators and parasitoids.',
      'Destroy crop residue and remove grassy weeds where larvae shelter.',
    ],
  ),
  'Maize___Common_Rust': guide(
    'Fungal disease',
    'Common rust is a fungal disease that covers maize leaves with powdery cinnamon-brown pustules.',
    ['Small oval cinnamon-brown pustules on both leaf surfaces', 'Pustules that darken as the plant matures', 'Yellowing and drying of leaves in severe cases'],
    'Spores are carried long distances by wind and need cool, humid weather and free moisture on leaves to infect.',
    [
      'Grow locally recommended hybrids with rust tolerance where available.',
      'Keep the crop balanced and avoid excess nitrogen that feeds soft growth.',
      'Scout after cool, humid spells and remove crop residue after harvest.',
    ],
  ),
  'Maize___Ear_Rot': guide(
    'Fungal disease',
    'Ear rot is a group of fungal diseases that discolour and mould maize ears and kernels.',
    ['Pink, white or greenish mould between kernels', 'Discoloured or shrivelled grain on part of the ear', 'Ears that break down when husked'],
    'Fungi enter through silks, wounds or insect damage and spread in wet weather, especially when rain falls near harvest.',
    [
      'Choose well-adapted hybrids and avoid late planting that exposes grain to wet weather.',
      'Manage ear-feeding insects and harvest promptly when the crop is mature.',
      'Dry grain quickly to a safe moisture level and discard mouldy ears.',
    ],
  ),
  'Maize___Fall_Armyworm': guide(
    'Insect pest',
    'Fall armyworm is a hungry moth pest that shreds maize whorls from the inside.',
    ['Window-pane feeding on young leaves', 'Ragged whorls with wet sawdust-like frass', 'Larvae with a pale inverted Y mark on the head'],
    'Moths migrate on wind and lay eggs on young maize; larvae feed in the whorl and are hardest to see early.',
    [
      'Inspect whorls weekly from emergence and look for fresh frass.',
      'Hand-collect larvae on small plots and preserve natural enemies.',
      'Avoid staggered late planting and manage grassy weeds and crop residue.',
    ],
  ),
  'Maize___Gray_Leaf_Spot': guide(
    'Fungal disease',
    'Gray leaf spot is a fungal disease that produces rectangular lesions running along maize leaf veins.',
    ['Small tan spots that grow into long grey-tan rectangles', 'Lesions running between veins and joining into larger patches', 'Lower leaves drying prematurely in severe cases'],
    'The fungus survives on maize residue and spreads by wind and rain in warm, humid weather with long leaf wetness.',
    [
      'Rotate with a non-host crop and manage maize residue after harvest.',
      'Plant tolerant hybrids suited to your region and sow at the recommended spacing.',
      'Balance nitrogen and scout lower leaves after humid weather.',
    ],
  ),
  'Maize___Healthy': healthy('maize', 'Check whorls for armyworm frass and leaf surfaces for rust pustules after humid weather.'),

  'Maize___Northern_Leaf_Blight': guide(
    'Fungal disease',
    'Northern leaf blight is a fungal disease with long cigar-shaped lesions on maize leaves.',
    ['Long grey-green to tan lesions with pointed ends', 'Lesions narrowing at both ends and running along the leaf', 'Drying of large leaf areas in severe cases'],
    'Spores spread by wind and rain from crop residue, especially in cool to moderate, humid weather.',
    [
      'Grow tolerant hybrids and rotate away from maize where blight is severe.',
      'Manage crop residue and avoid dense stands that trap humidity.',
      'Keep nutrition balanced and scout lower leaves after wet weather.',
    ],
  ),
  'Maize___Stem_Borer': guide(
    'Insect pest',
    'Maize stem borers tunnel into stalks and cobs and weaken the plant.',
    ['Small shot holes in young leaves in a row', 'Dead central shoot in young plants', 'Tunnels and larvae inside the stalk or cob'],
    'Moths lay eggs on leaves and larvae bore into the stem; the pest survives in maize and sorghum stubble between seasons.',
    [
      'Destroy maize and sorghum stubble after harvest and rotate with a non-host.',
      'Scout for shot-hole feeding and egg masses on leaves during vegetative growth.',
      'Conserve natural enemies and use pheromone traps where available to time action.',
    ],
  ),

  // ------------------------------------------------------------------ Orange
  'Orange___Citrus_Greening': guide(
    'Bacterial disease',
    'Citrus greening (HLB) is a bacterial disease of citrus that blocks nutrient flow and slowly declines the tree.',
    ['Blotchy, asymmetric yellow mottling on leaves', 'Small upright leaves and thin, lopsided or bitter fruit', 'Branch dieback and slow decline of the tree'],
    'The bacterium is spread by the citrus psyllid insect and through infected budwood or nursery plants; it cannot be cured once established.',
    [
      'Plant only certified disease-free nursery stock and inspect trees for psyllids.',
      'Remove badly infected trees as advised locally to reduce spread.',
      'Keep trees well nourished and follow local guidance for psyllid monitoring.',
    ],
  ),

  // ------------------------------------------------------------------- Peach
  'Peach___Bacterial_Spot': guide(
    'Bacterial disease',
    'Bacterial spot is a bacterial disease that spots peach leaves, twigs and fruit.',
    ['Small angular purple-brown spots on leaves', 'Spots dropping out to leave shot holes', 'Dark sunken spots on fruit and twig cankers'],
    'Bacteria spread by rain splash, wind and contaminated pruning tools, and multiply quickly in warm, wet weather.',
    [
      'Choose resistant peach varieties and prune for open airflow.',
      'Avoid overhead irrigation and do not prune or pick while foliage is wet.',
      'Remove infected twigs and fallen leaves, and clean tools between trees.',
    ],
  ),
  'Peach___Healthy': healthy('peach', 'Inspect leaf undersides and young fruit for spots, aphids or scale.'),

  // ------------------------------------------------------------------ Potato
  'Potato___Early_Blight': guide(
    'Fungal disease',
    'Early blight is a fungal disease of potato that starts as dark target-like spots on older leaves.',
    ['Dark brown spots with concentric rings on lower leaves', 'Yellowing around spots and upward spread', 'Dry brown leaves that stay attached in severe cases'],
    'The fungus survives in crop residue and soil and spreads by wind and splash in warm, humid weather.',
    [
      'Rotate with non-host crops and remove potato haulms and debris after harvest.',
      'Keep plants well spaced and water at the base to shorten leaf wetness.',
      'Choose tolerant varieties and keep nitrogen balanced.',
    ],
  ),
  'Potato___Healthy': healthy('potato', 'Check lower leaves for dark spots and inspect tubers at harvest for rot.'),

  'Potato___Late_Blight': guide(
    'Fungal-like disease',
    'Late blight is a fast-spreading water-mould disease that can destroy potato foliage within days.',
    ['Water-soaked grey-green spots that turn dark brown-black', 'Pale fuzzy growth on the underside of spots in humid weather', 'Whole leaves and stems collapsing quickly'],
    'Spores spread by wind and rain splash in cool, wet weather and can move between neighbouring fields fast.',
    [
      'Use certified seed and avoid overhead irrigation that keeps leaves wet.',
      'Remove and destroy infected plants promptly and keep volunteers out of the field.',
      'Rotate away from potatoes and tomatoes and scout after cool, wet spells.',
    ],
  ),

  // --------------------------------------------------------------- Raspberry
  'Raspberry___Healthy': healthy('raspberry', 'Check leaf undersides for aphids and inspect canes for spots or cane damage.'),

  // -------------------------------------------------------------------- Rice
  'Rice___Bacterial_Blight': guide(
    'Bacterial disease',
    'Bacterial blight is a bacterial disease of rice that yellows and dries leaf margins and wilts seedlings.',
    ['Yellow-white lesions starting from leaf tips and margins', 'Grey-brown dried leaf edges with a wavy yellow border', 'Seedlings wilting or turning pale in nursery beds'],
    'Bacteria survive in seed and stubble and spread by rain splash, irrigation water and wind-driven mist.',
    [
      'Use clean seed and destroy rice stubble after harvest.',
      'Keep nitrogen balanced and avoid excess top-dressing that softens leaves.',
      'Avoid clipping seedling tips or flooding seedlings for long periods.',
    ],
  ),
  'Rice___Blast': guide(
    'Fungal disease',
    'Rice blast is a fungal disease that forms diamond-shaped leaf lesions and can rot the neck of the panicle.',
    ['Spindle or diamond-shaped spots with grey centres and brown borders', 'Lesions joining to kill large leaf areas', 'Brown-black neck rot that makes panicles fall over'],
    'Spores spread by wind and mist in humid weather with cool nights and frequent nitrogen applications.',
    [
      'Grow blast-resistant varieties suited to your region and sow clean seed.',
      'Avoid excess nitrogen and split applications to match crop demand.',
      'Keep water management steady and remove stubble and infected straw.',
    ],
  ),
  'Rice___Brown_Spot': guide(
    'Fungal disease',
    'Brown spot is a fungal disease of rice that produces small oval brown spots on leaves and glumes.',
    ['Small oval brown spots with a yellow halo', 'Spots on seedlings and older leaves', 'Poor grain filling in severe nutrient-stressed crops'],
    'The fungus survives on seed and stubble and spreads by wind; it is worse in nutrient-poor, drought-stressed fields.',
    [
      'Use clean seed and balance nutrition, especially potassium and organic matter.',
      'Rotate and manage rice stubble instead of leaving it in the field.',
      'Keep soil moisture steady and scout leaves from the seedling stage.',
    ],
  ),
  'Rice___Leaf_Smut': guide(
    'Fungal disease',
    'Rice leaf smut is a fungal disease that raises small dark spots on rice leaves.',
    ['Tiny raised brown-black spots on leaf surfaces', 'Spots with a pale halo that later dry out', 'Heavily spotted leaves yellowing early'],
    'Spores survive on seed and crop residue and spread by wind during humid weather.',
    [
      'Sow clean, healthy seed and rotate with a non-host crop.',
      'Remove and incorporate or destroy rice stubble after harvest.',
      'Keep nitrogen balanced and scout leaves after long humid spells.',
    ],
  ),
  'Rice___Tungro': guide(
    'Viral disease',
    'Tungro is a viral disease of rice spread by green leafhoppers that stunts plants and turns leaves yellow-orange.',
    ['Yellow to orange discoloration starting from leaf tips', 'Stunted plants with fewer tillers', 'Panicles that stay small or fail to emerge fully'],
    'The virus is carried by green leafhoppers and spreads when infected hoppers move into young rice fields.',
    [
      'Plant resistant varieties and use clean seedlings for nursery beds.',
      'Remove infected plants early and keep nurseries away from infected stubble.',
      'Follow local advice for leafhopper monitoring and synchronous planting.',
    ],
  ),

  // ----------------------------------------------------------------- Soybean
  'Soybean___Healthy': healthy('soybean', 'Check leaf undersides for whitefly, aphids or mite stippling.'),

  // ------------------------------------------------------------------ Squash
  'Squash___Powdery_Mildew': powderyMildew('squash', 'shaded or crowded vines keep leaves humid longer'),

  // -------------------------------------------------------------- Strawberry
  'Strawberry___Healthy': healthy('strawberry', 'Inspect leaf undersides for mites and remove old leaves to keep airflow open.'),

  'Strawberry___Leaf_Scorch': guide(
    'Fungal disease',
    'Strawberry leaf scorch is a fungal disease that spots leaves and dries the leaf margins.',
    ['Small purple spots that enlarge with grey-white centres', 'Spots with dark purple borders and yellowing around them', 'Leaf margins browning and drying like scorch'],
    'The fungus survives on infected leaves and spreads by rain splash and overhead irrigation in mild weather.',
    [
      'Use clean planting material and rotate away from strawberries for a season.',
      'Space plants well, remove old leaves and water at the base.',
      'Clear fallen leaves and debris after harvest to reduce carry-over.',
    ],
  ),

  // --------------------------------------------------------------- Sugarcane
  'Sugarcane___Healthy': healthy('sugarcane', 'Inspect leaf undersides for aphids and check young shoots for mosaic mottling.'),

  'Sugarcane___Mosaic': guide(
    'Viral disease',
    'Sugarcane mosaic is a viral disease that causes mottled yellow-green leaves and stunted growth.',
    ['Irregular yellow-green mottling or streaks on leaves', 'Stunted clumps with thin canes', 'Symptoms strongest on young leaves'],
    'The virus spreads mainly through infected planting setts and can move between plants on sap-feeding insects and cutting tools.',
    [
      'Plant certified disease-free setts and choose resistant varieties.',
      'Rogue out infected clumps early and clean cutting tools between stools.',
      'Keep weed hosts and sap-feeding insects in check around the field.',
    ],
  ),
  'Sugarcane___Red_Rot': guide(
    'Fungal disease',
    'Sugarcane red rot is a fungal disease that rots the inner stalk and turns leaves yellow and dry.',
    ['Reddening inside the stalk, often with white cross-bands', 'Yellowing and drying of leaves from lower leaves upward', 'Sour fermented smell in badly affected canes'],
    'The fungus survives in infected setts, soil and crop residue and spreads through water, tools and planting material.',
    [
      'Use disease-free setts from a clean seed nursery and rotate with a non-host crop.',
      'Avoid waterlogging and remove infected stools with their roots.',
      'Clean knives and planting tools and burn or bury infected trash away from the field.',
    ],
  ),
  'Sugarcane___Red_Rust': guide(
    'Fungal disease',
    'Sugarcane red rust is a fungal disease that produces reddish-brown pustules on sugarcane leaves.',
    ['Small reddish-brown powdery pustules on leaf surfaces', 'Yellowing around pustules and drying of older leaves', 'Dense pustules in humid weather'],
    'Spores spread by wind in warm, humid weather and survive on volunteer plants and crop residue.',
    [
      'Grow resistant varieties recommended for your area and use healthy setts.',
      'Keep nutrition balanced and avoid excess nitrogen.',
      'Manage volunteer plants and remove crop residue after harvest.',
    ],
  ),
  'Sugarcane___Yellow_Rust': guide(
    'Fungal disease',
    'Sugarcane yellow rust is a fungal disease that covers leaves with yellow-orange pustules.',
    ['Bright yellow-orange powdery pustules on leaves', 'Yellow streaks and drying of affected leaves', 'Severe spotting on younger leaves in humid weather'],
    'Spores spread by wind in warm, humid weather and build up on volunteer plants and ratoon crops.',
    [
      'Choose resistant varieties and plant healthy setts from a clean nursery.',
      'Balance nitrogen and potassium and avoid dense, shaded stands.',
      'Scout ratoon crops early and manage volunteer hosts and residue.',
    ],
  ),

  // ------------------------------------------------------------------ Tomato
  'Tomato___Bacterial_Spot': guide(
    'Bacterial disease',
    'Bacterial spot is a bacterial disease of tomato that spots leaves, stems and fruit in warm, wet weather.',
    ['Small dark water-soaked spots with yellow halos', 'Spots joining and causing early leaf drop', 'Small rough raised scabs on green fruit'],
    'Bacteria spread by rain splash, overhead irrigation and contaminated seed, hands and tools.',
    [
      'Use disease-free seed and rotate away from tomatoes and peppers.',
      'Water at the base, stake plants and avoid working while foliage is wet.',
      'Remove infected debris and keep hands and tools clean between plants.',
    ],
  ),
  'Tomato___Early_Blight': guide(
    'Fungal disease',
    'Early blight is a fungal disease that starts on lower tomato leaves with dark target-like spots.',
    ['Dark brown spots with concentric rings on older leaves', 'Yellowing around spots and upward spread', 'Stem lesions and sunken spots near the fruit stem'],
    'The fungus survives in soil and debris and spreads by wind and rain splash onto lower leaves.',
    [
      'Rotate with non-host crops and mulch to stop soil splash onto leaves.',
      'Remove lower infected leaves, stake plants and water at the base.',
      'Choose tolerant varieties and avoid excess nitrogen.',
    ],
  ),
  'Tomato___Healthy': healthy('tomato', 'Check leaf undersides for whitefly or mites and remove yellowing lower leaves.'),

  'Tomato___Late_Blight': guide(
    'Fungal-like disease',
    'Late blight is a fast-moving water-mould disease that can collapse tomato plants in cool, wet weather.',
    ['Water-soaked dark green to brown patches on leaves', 'Pale fuzzy mould on the underside in humid conditions', 'Stems and fruit turning brown and rotting quickly'],
    'Spores spread by wind and rain splash in cool, wet weather and move quickly between nearby plants.',
    [
      'Avoid overhead irrigation and remove infected plants promptly.',
      'Rotate away from tomatoes and potatoes and destroy crop debris.',
      'Use certified transplants and scout after cool, rainy spells.',
    ],
  ),
  'Tomato___Leaf_Mold': guide(
    'Fungal disease',
    'Tomato leaf mold is a fungal disease that yellows upper leaves and grows olive-green mould underneath.',
    ['Pale yellow-green blotches on the upper leaf surface', 'Olive-green velvety mould on the underside', 'Leaves curling, drying and dropping in humid conditions'],
    'Spores spread in humid air and on hands and tools, especially in crowded or enclosed growing areas.',
    [
      'Improve ventilation and space plants so leaves dry quickly.',
      'Prune lower leaves and water at the base, not overhead.',
      'Choose leaf-mold-tolerant varieties and remove badly infected leaves.',
    ],
  ),
  'Tomato___Mosaic_Virus': guide(
    'Viral disease',
    'Tomato mosaic virus causes mottled leaves, distortion and stunted growth and spreads easily on hands and tools.',
    ['Light and dark green mottled or mosaic leaves', 'Narrow curled leaflets and stunted plants', 'Yellow patches or uneven ripening on fruit'],
    'The virus spreads by contact with infected sap on hands, tools and clothing, through seed and by grafting.',
    [
      'Use resistant varieties and certified seed, and wash hands before handling plants.',
      'Remove infected plants early and clean tools between plants.',
      'Avoid tobacco products near the crop and keep weeds under control.',
    ],
  ),
  'Tomato___Septoria_Leaf_Spot': guide(
    'Fungal disease',
    'Septoria leaf spot is a fungal disease that covers tomato leaves with small spots and causes heavy leaf drop.',
    ['Small round spots with grey-white centres and dark margins', 'Tiny black dots inside the pale centres', 'Lower leaves yellowing and dropping early'],
    'Spores spread by rain splash and irrigation from infected debris and soil onto lower leaves.',
    [
      'Mulch the soil and remove lower infected leaves as soon as spots appear.',
      'Water at the base and stake plants so leaves dry quickly.',
      'Rotate with non-host crops and clear old tomato debris after harvest.',
    ],
  ),
  'Tomato___Spider_Mites': guide(
    'Mite pest',
    'Spider mites are tiny sap-sucking pests that yellow and bronze tomato leaves in hot, dry weather.',
    ['Fine pale stippling on leaves that turns bronze or yellow', 'Fine webbing on leaf undersides and between shoots', 'Dry, brittle leaves with tiny moving specks underneath'],
    'Mites multiply fast in hot, dry weather and move on wind and clothing from weeds or older crops.',
    [
      'Check leaf undersides with a hand lens and keep plants well watered.',
      'Conserve predatory mites and avoid broad-spectrum sprays that kill them.',
      'Remove badly infested leaves and keep dusty field edges and weeds down.',
    ],
  ),
  'Tomato___Target_Spot': guide(
    'Fungal disease',
    'Target spot is a fungal disease that produces brown concentric-ringed spots on tomato leaves and fruit.',
    ['Round brown spots with fine concentric rings', 'Yellow halos and early drop of infected leaves', 'Small sunken dark spots on green fruit'],
    'Spores spread by wind and rain splash in warm, humid weather and survive on crop debris.',
    [
      'Rotate with non-host crops and clear tomato debris after harvest.',
      'Stake plants and space them for airflow; water at the base.',
      'Remove infected lower leaves early and scout after warm, wet spells.',
    ],
  ),
  'Tomato___Yellow_Leaf_Curl_Virus': guide(
    'Viral disease',
    'Tomato yellow leaf curl virus stunts plants and curls leaves upward and is spread by whiteflies.',
    ['Upward curling and yellowing of leaf margins', 'Small thick leaves and very short internodes', 'Stunted plants with heavy flower drop'],
    'The virus is carried by whiteflies and moves with infected seedlings and whiteflies blown between fields.',
    [
      'Plant resistant varieties and certified whitefly-free seedlings.',
      'Monitor whiteflies on leaf undersides and manage weed hosts nearby.',
      'Remove infected plants early and avoid planting next to older infested crops.',
    ],
  ),

  // ------------------------------------------------------------------- Wheat
  'Wheat___Aphid': guide(
    'Insect pest',
    'Wheat aphids are sap-sucking insects that cluster on leaves and ears and reduce grain filling.',
    ['Small green or dark aphids on leaves and developing ears', 'Sticky honeydew and sooty mould on foliage', 'Yellowing and shrivelled grain in heavy infestations'],
    'Aphids spread on wind and build up quickly in mild weather, especially on lush, over-fertilised crops.',
    [
      'Scout leaves and emerging ears from jointing onward and check for ladybirds and wasps.',
      'Avoid excess nitrogen and keep field margins free of grassy weeds.',
      'Conserve natural enemies and treat only when local thresholds are reached.',
    ],
  ),
  'Wheat___Black_Rust': guide(
    'Fungal disease',
    'Black rust (stem rust) is a fungal disease that covers wheat stems and leaf sheaths with dark powdery pustules.',
    ['Dark brown to black elongated powdery pustules on stems and sheaths', 'Torn ragged edges around pustules', 'Weak stems and shrivelled grain in severe cases'],
    'Spores spread long distances by wind in cool, moist weather and build up on volunteer wheat.',
    [
      'Grow resistant wheat varieties suited to your sowing time.',
      'Sow timely and keep nutrition balanced without late heavy nitrogen.',
      'Remove volunteer wheat and monitor stems after cool, humid spells.',
    ],
  ),
  'Wheat___Brown_Rust': guide(
    'Fungal disease',
    'Brown rust (leaf rust) is a fungal disease that scatters orange-brown pustules over wheat leaves.',
    ['Small round orange-brown pustules on upper leaf surfaces', 'Yellowing and drying of leaves in heavy infections', 'Pustules that darken as the crop matures'],
    'Spores spread by wind in humid weather with moderate temperatures and survive on volunteer wheat and stubble.',
    [
      'Choose leaf-rust-resistant varieties recommended for your area.',
      'Sow timely and balance nitrogen to avoid overly lush late growth.',
      'Scout lower leaves early and manage volunteer wheat around fields.',
    ],
  ),
  'Wheat___Flag_Smut': guide(
    'Fungal disease',
    'Flag smut is a seed- and soil-borne fungal disease that stunts wheat and produces dark powdery streaks on leaves.',
    ['Grey-black powdery streaks running along leaf blades', 'Twisted, flag-like curled leaves', 'Stunted plants and reduced tillering'],
    'Spores survive on seed and in soil and spread with infested seed, wind and farm machinery.',
    [
      'Sow certified clean seed from a reliable source.',
      'Rotate with a non-host crop and clean machinery between fields.',
      'Remove and destroy infected plants and avoid moving infested soil.',
    ],
  ),
  'Wheat___Healthy': healthy('wheat', 'Inspect stems and leaf undersides for rust pustules and aphid colonies after humid weather.'),

  'Wheat___Leaf_Blight': guide(
    'Fungal disease',
    'Wheat leaf blight is a fungal disease that forms oval brown lesions with pale centres on leaves.',
    ['Oval brown lesions with pale grey centres and yellow halos', 'Lesions joining to dry large leaf areas', 'Dark spots on glumes in severe cases'],
    'Spores survive on crop residue and spread by wind and rain in warm, humid weather.',
    [
      'Rotate with a non-host crop and manage wheat residue after harvest.',
      'Choose tolerant varieties and avoid dense, over-fertilised stands.',
      'Scout lower leaves after warm, wet spells and remove volunteer wheat.',
    ],
  ),
  'Wheat___Mite': guide(
    'Mite pest',
    'Wheat mites are tiny sap-sucking pests that silver and yellow leaves in dry, hot weather.',
    ['Fine pale stippling or silvering on leaves', 'Yellowing and browning of leaf tips', 'Tiny mites visible on leaves with a hand lens'],
    'Mites build up in hot, dry, dusty weather and move on wind from field edges and volunteer wheat.',
    [
      'Check leaves with a hand lens, especially in dry hot spells.',
      'Avoid moisture stress and keep dusty field margins and weeds down.',
      'Conserve predatory mites and avoid sprays that reduce natural enemies.',
    ],
  ),
  'Wheat___Powdery_Mildew': guide(
    'Fungal disease',
    'Wheat powdery mildew is a fungal disease that coats leaves and stems with white-grey powdery growth.',
    ['White to grey powdery patches on leaves and stems', 'Yellowing and drying of tissue beneath heavy growth', 'Stunted plants in severe early infections'],
    'Spores spread by wind in cool, humid, cloudy weather and build up in dense, heavily fertilised crops.',
    [
      'Grow resistant varieties and sow at the recommended rate.',
      'Avoid excess nitrogen and keep grassy weeds and volunteers down.',
      'Open dense stands where practical and scout lower leaves early.',
    ],
  ),
  'Wheat___Scab': guide(
    'Fungal disease',
    'Wheat scab (head blight) is a fungal disease that bleaches ears and shrivels grain, often leaving pinkish mould.',
    ['Bleached spikelets or whole ears while the stem stays green', 'Pinkish-orange mould at the base of glumes in humid weather', 'Shrivelled, lightweight grain with a dull chalky look'],
    'The fungus survives on maize and wheat residue and spreads by rain splash and wind during flowering in wet, humid weather.',
    [
      'Rotate away from wheat after maize and manage crop residue.',
      'Choose moderately resistant varieties and sow timely for your region.',
      'Avoid dense stands and late nitrogen that prolongs flowering in wet weather.',
    ],
  ),
  'Wheat___Stem_Fly': guide(
    'Insect pest',
    'Wheat stem fly larvae tunnel inside young stems and cut off growing shoots.',
    ['Stunted, yellowing or dead central shoots', 'Small maggots found inside the lower stem', 'Patchy crop stand with missing tillers'],
    'Flies lay eggs on young wheat leaves and maggots move down into the stem; late-sown crops are often hit harder.',
    [
      'Sow at the recommended time and avoid very late planting.',
      'Destroy wheat stubble and volunteer plants after harvest.',
      'Inspect young crops for dead hearts and follow local guidance for action.',
    ],
  ),
  'Wheat___Yellow_Rust': guide(
    'Fungal disease',
    'Yellow rust (stripe rust) is a fungal disease that forms bright yellow pustules in stripes along wheat leaves.',
    ['Bright yellow pustules arranged in rows along leaves', 'Yellow streaks that spread across the leaf', 'Premature drying and weak grain filling in severe cases'],
    'Spores spread long distances by wind in cool, moist weather and multiply quickly on susceptible varieties.',
    [
      'Grow resistant varieties and sow at the recommended time for your area.',
      'Balance nitrogen and avoid overly lush, dense crop canopies.',
      'Scout leaves early after cool, humid weather and remove volunteer wheat.',
    ],
  ),
};

export function guideCount() {
  return Object.keys(GUIDES).length;
}

export function parsePlantDiseaseLabel(label) {
  if (typeof label !== 'string') return null;
  const separator = label.indexOf('___');
  if (separator <= 0) return null;
  const cropKey = label.slice(0, separator);
  const conditionKey = label.slice(separator + 3);
  const crop = PLANT_CROP_LABELS[cropKey];
  if (!crop || !conditionKey) return null;
  const healthyFlag = conditionKey === 'Healthy';
  return {
    label,
    cropKey,
    crop,
    conditionKey,
    condition: healthyFlag ? 'Healthy' : conditionLabel(conditionKey),
    healthy: healthyFlag,
  };
}

export function plantDiseaseGuide(label) {
  const guideForLabel = GUIDES[label];
  if (!guideForLabel) return null;
  return guideForLabel;
}

export { GUIDES as PLANT_DISEASE_GUIDES };
