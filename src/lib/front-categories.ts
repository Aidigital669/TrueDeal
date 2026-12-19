export type FrontCategoryItem = {
  category: string;
  products: string;
  query: string;
};

export interface FrontCategoryGroup {
  id?: string;
  groupTitle: string;
  slug: string;
  iconKey: string;
  accentColor: string;
  isFeatured: boolean;
  order: number;
  items: FrontCategoryItem[];
}

export interface AccentColorStyle {
  key: string;
  label: string;
  iconClass: string;
  hoverBorderClass: string;
  swatchClass: string;
}

export const FRONT_CATEGORY_COLORS: Record<string, AccentColorStyle> = {
  amber: {
    key: "amber",
    label: "Amber",
    iconClass: "text-amber-500",
    hoverBorderClass: "hover:border-amber-500/50 hover:shadow-md hover:shadow-amber-500/15",
    swatchClass: "bg-amber-500",
  },
  rose: {
    key: "rose",
    label: "Rose",
    iconClass: "text-rose-500",
    hoverBorderClass: "hover:border-rose-500/50 hover:shadow-md hover:shadow-rose-500/15",
    swatchClass: "bg-rose-500",
  },
  sky: {
    key: "sky",
    label: "Sky",
    iconClass: "text-sky-500",
    hoverBorderClass: "hover:border-sky-500/50 hover:shadow-md hover:shadow-sky-500/15",
    swatchClass: "bg-sky-500",
  },
  emerald: {
    key: "emerald",
    label: "Emerald",
    iconClass: "text-emerald-500",
    hoverBorderClass: "hover:border-emerald-500/50 hover:shadow-md hover:shadow-emerald-500/15",
    swatchClass: "bg-emerald-500",
  },
  cyan: {
    key: "cyan",
    label: "Cyan",
    iconClass: "text-cyan-500",
    hoverBorderClass: "hover:border-cyan-500/50 hover:shadow-md hover:shadow-cyan-500/15",
    swatchClass: "bg-cyan-500",
  },
  violet: {
    key: "violet",
    label: "Violet",
    iconClass: "text-violet-500",
    hoverBorderClass: "hover:border-violet-500/50 hover:shadow-md hover:shadow-violet-500/15",
    swatchClass: "bg-violet-500",
  },
  indigo: {
    key: "indigo",
    label: "Indigo",
    iconClass: "text-indigo-500",
    hoverBorderClass: "hover:border-indigo-500/50 hover:shadow-md hover:shadow-indigo-500/15",
    swatchClass: "bg-indigo-500",
  },
  orange: {
    key: "orange",
    label: "Orange",
    iconClass: "text-orange-500",
    hoverBorderClass: "hover:border-orange-500/50 hover:shadow-md hover:shadow-orange-500/15",
    swatchClass: "bg-orange-500",
  },
  teal: {
    key: "teal",
    label: "Teal",
    iconClass: "text-teal-500",
    hoverBorderClass: "hover:border-teal-500/50 hover:shadow-md hover:shadow-teal-500/15",
    swatchClass: "bg-teal-500",
  },
  lime: {
    key: "lime",
    label: "Lime",
    iconClass: "text-lime-500",
    hoverBorderClass: "hover:border-lime-500/50 hover:shadow-md hover:shadow-lime-500/15",
    swatchClass: "bg-lime-500",
  },
  pink: {
    key: "pink",
    label: "Pink",
    iconClass: "text-pink-500",
    hoverBorderClass: "hover:border-pink-500/50 hover:shadow-md hover:shadow-pink-500/15",
    swatchClass: "bg-pink-500",
  },
  blue: {
    key: "blue",
    label: "Blue",
    iconClass: "text-blue-500",
    hoverBorderClass: "hover:border-blue-500/50 hover:shadow-md hover:shadow-blue-500/15",
    swatchClass: "bg-blue-500",
  },
};

export function getAccentStyle(colorKey?: string | null): AccentColorStyle {
  if (colorKey && FRONT_CATEGORY_COLORS[colorKey]) {
    return FRONT_CATEGORY_COLORS[colorKey];
  }
  return FRONT_CATEGORY_COLORS.indigo;
}

export function parseCategoryTags(rawTags: unknown): FrontCategoryItem[] {
  if (!Array.isArray(rawTags)) return [];

  const parsed: FrontCategoryItem[] = [];
  for (const entry of rawTags) {
    if (entry && typeof entry === "object") {
      const obj = entry as Record<string, unknown>;
      const category = String(obj.category || obj.name || "").trim();
      const products = String(obj.products || "").trim();
      if (!category) continue;
      parsed.push({
        category,
        products: products || category,
        query: String(obj.query || (products ? `${category}: ${products}` : category)).trim(),
      });
    } else if (typeof entry === "string") {
      const str = entry.trim();
      if (!str) continue;
      const pipeIdx = str.indexOf("|");
      if (pipeIdx > 0) {
        const category = str.slice(0, pipeIdx).trim();
        const products = str.slice(pipeIdx + 1).trim();
        parsed.push({
          category,
          products: products || category,
          query: products ? `${category}: ${products}` : category,
        });
      } else {
        parsed.push({
          category: str,
          products: "Explore verified suppliers & listings",
          query: str,
        });
      }
    }
  }
  return parsed;
}

export const LEGACY_DEFAULT_SLUGS = new Set([
  "real-estate",
  "electronics",
  "ayurveda",
  "industrial",
  "fashion",
  "home",
]);

export const DEFAULT_CONSTRUCTION_CATEGORIES: FrontCategoryGroup[] = [
  {
    groupTitle: "2. Foundation and Structural Construction",
    slug: "foundation-structural-construction",
    iconKey: "faHelmetSafety",
    accentColor: "amber",
    isFeatured: true,
    order: 1,
    items: [
      {
        category: "Cement and cementitious materials",
        products: "OPC, PPC, PSC, white cement, fly ash, GGBS",
        query: "Cement and cementitious materials: OPC, PPC, PSC, white cement, fly ash, GGBS",
      },
      {
        category: "Sand and aggregates",
        products: "Manufactured sand, plaster sand, natural sand, crushed stone, coarse aggregates",
        query: "Sand and aggregates: manufactured sand, plaster sand, natural sand, crushed stone, coarse aggregates",
      },
      {
        category: "Concrete products",
        products: "Ready mix concrete, dry concrete mixes, precast components, spacers, cover blocks",
        query: "Concrete products: ready mix concrete, dry concrete mixes, precast components, spacers, cover blocks",
      },
      {
        category: "Reinforcement steel",
        products: "TMT bars, binding wire, welded wire mesh, couplers, chairs",
        query: "Reinforcement steel: TMT bars, binding wire, welded wire mesh, couplers, chairs",
      },
      {
        category: "Structural steel",
        products: "Beams, channels, angles, plates, hollow sections, columns, purlins",
        query: "Structural steel: beams, channels, angles, plates, hollow sections, columns, purlins",
      },
      {
        category: "Foundation and ground engineering",
        products: "Piling accessories, pile cages, bentonite, geotextiles, geogrids, geomembranes",
        query: "Foundation and ground engineering: piling accessories, pile cages, bentonite, geotextiles, geogrids, geomembranes",
      },
      {
        category: "Formwork and shuttering",
        products: "Shuttering plywood, aluminium formwork, steel formwork, props, tie rods",
        query: "Formwork and shuttering: shuttering plywood, aluminium formwork, steel formwork, props, tie rods",
      },
      {
        category: "Scaffolding and access",
        products: "Cuplock scaffolding, H frames, pipes, clamps, platforms, ladders",
        query: "Scaffolding and access: cuplock scaffolding, H frames, pipes, clamps, platforms, ladders",
      },
      {
        category: "Construction chemicals",
        products: "Concrete admixtures, curing compounds, bonding agents, grouts, repair mortars",
        query: "Construction chemicals: concrete admixtures, curing compounds, bonding agents, grouts, repair mortars",
      },
      {
        category: "Fasteners and fixing systems",
        products: "Nuts, bolts, screws, anchor bolts, chemical anchors, brackets, washers",
        query: "Fasteners and fixing systems: nuts, bolts, screws, anchor bolts, chemical anchors, brackets, washers",
      },
    ],
  },
  {
    groupTitle: "3. Walls, Partitions and Roofing",
    slug: "walls-partitions-roofing",
    iconKey: "faTrowelBricks",
    accentColor: "rose",
    isFeatured: true,
    order: 2,
    items: [
      {
        category: "Bricks and building blocks",
        products: "Clay bricks, fly ash bricks, AAC blocks, concrete blocks, hollow blocks",
        query: "Bricks and building blocks: clay bricks, fly ash bricks, AAC blocks, concrete blocks, hollow blocks",
      },
      {
        category: "Mortar and plaster",
        products: "Block joining mortar, ready mix plaster, cement plaster, gypsum plaster, wall putty",
        query: "Mortar and plaster: block joining mortar, ready mix plaster, cement plaster, gypsum plaster, wall putty",
      },
      {
        category: "Internal partitions",
        products: "Gypsum boards, cement boards, calcium silicate boards, metal studs, glass partitions",
        query: "Internal partitions: gypsum boards, cement boards, calcium silicate boards, metal studs, glass partitions",
      },
      {
        category: "Roofing products",
        products: "Metal roofing sheets, roof tiles, polycarbonate sheets, insulated panels",
        query: "Roofing products: metal roofing sheets, roof tiles, polycarbonate sheets, insulated panels",
      },
      {
        category: "Waterproofing products",
        products: "Liquid membranes, sheet membranes, bituminous membranes, coatings, sealants",
        query: "Waterproofing products: liquid membranes, sheet membranes, bituminous membranes, coatings, sealants",
      },
      {
        category: "Thermal and acoustic insulation",
        products: "Glass wool, rock wool, insulation boards, acoustic panels",
        query: "Thermal and acoustic insulation: glass wool, rock wool, insulation boards, acoustic panels",
      },
      {
        category: "Expansion joint products",
        products: "Joint fillers, sealants, joint covers, movement joint profiles",
        query: "Expansion joint products: joint fillers, sealants, joint covers, movement joint profiles",
      },
    ],
  },
  {
    groupTitle: "4. Doors, Windows and Building Exterior",
    slug: "doors-windows-building-exterior",
    iconKey: "faDoorOpen",
    accentColor: "sky",
    isFeatured: true,
    order: 3,
    items: [
      {
        category: "Doors and frames",
        products: "Main doors, flush doors, laminated doors, steel doors, aluminium doors, uPVC doors",
        query: "Doors and frames: main doors, flush doors, laminated doors, steel doors, aluminium doors, uPVC doors",
      },
      {
        category: "Windows and ventilators",
        products: "Aluminium windows, uPVC windows, sliding windows, casement windows, mosquito mesh",
        query: "Windows and ventilators: aluminium windows, uPVC windows, sliding windows, casement windows, mosquito mesh",
      },
      {
        category: "Architectural glass",
        products: "Toughened glass, laminated glass, insulated glass units, solar control glass, mirrors",
        query: "Architectural glass: toughened glass, laminated glass, insulated glass units, solar control glass, mirrors",
      },
      {
        category: "Door and window hardware",
        products: "Locks, handles, hinges, door closers, floor springs, sliding systems",
        query: "Door and window hardware: locks, handles, hinges, door closers, floor springs, sliding systems",
      },
      {
        category: "Facade and cladding",
        products: "Curtain walls, ACP panels, stone cladding, terracotta panels, HPL panels, louvers",
        query: "Facade and cladding: curtain walls, ACP panels, stone cladding, terracotta panels, HPL panels, louvers",
      },
      {
        category: "Railings and protective metalwork",
        products: "Stair railings, balcony railings, glass railings, window grills, gates",
        query: "Railings and protective metalwork: stair railings, balcony railings, glass railings, window grills, gates",
      },
      {
        category: "Exterior shading",
        products: "Canopies, pergolas, awnings, sunshades, architectural screens",
        query: "Exterior shading: canopies, pergolas, awnings, sunshades, architectural screens",
      },
    ],
  },
  {
    groupTitle: "5. Flooring, Finishes and Interiors",
    slug: "flooring-finishes-interiors",
    iconKey: "faPaintRoller",
    accentColor: "emerald",
    isFeatured: true,
    order: 4,
    items: [
      {
        category: "Tiles",
        products: "Vitrified, ceramic, porcelain, parking, anti-skid and wall tiles",
        query: "Tiles: vitrified, ceramic, porcelain, parking, anti-skid and wall tiles",
      },
      {
        category: "Natural stone",
        products: "Marble, granite, Kota stone, sandstone, slate, paving stone",
        query: "Natural stone: marble, granite, Kota stone, sandstone, slate, paving stone",
      },
      {
        category: "Specialised flooring",
        products: "Wooden, laminate, vinyl, SPC, carpet tiles, epoxy and industrial flooring",
        query: "Specialised flooring: wooden, laminate, vinyl, SPC, carpet tiles, epoxy and industrial flooring",
      },
      {
        category: "Tile and stone installation",
        products: "Adhesives, spacers, levelling clips, grout, epoxy grout, stone sealers",
        query: "Tile and stone installation: adhesives, spacers, levelling clips, grout, epoxy grout, stone sealers",
      },
      {
        category: "Paints and coatings",
        products: "Interior paints, exterior paints, primers, enamels, texture coatings",
        query: "Paints and coatings: interior paints, exterior paints, primers, enamels, texture coatings",
      },
      {
        category: "Wall finishes",
        products: "Wallpaper, decorative panels, veneers, laminates, wall mouldings",
        query: "Wall finishes: wallpaper, decorative panels, veneers, laminates, wall mouldings",
      },
      {
        category: "Ceiling systems",
        products: "Gypsum ceilings, mineral fibre tiles, metal ceilings, grid systems",
        query: "Ceiling systems: gypsum ceilings, mineral fibre tiles, metal ceilings, grid systems",
      },
      {
        category: "Wood and panel products",
        products: "Plywood, MDF, HDF, particle boards, blockboards, WPC boards",
        query: "Wood and panel products: plywood, MDF, HDF, particle boards, blockboards, WPC boards",
      },
      {
        category: "Kitchen products",
        products: "Modular kitchens, countertops, sinks, faucets, baskets, hinges, chimneys, hobs",
        query: "Kitchen products: modular kitchens, countertops, sinks, faucets, baskets, hinges, chimneys, hobs",
      },
      {
        category: "Storage and interior joinery",
        products: "Wardrobes, cabinets, vanity units, shelves, storage fittings",
        query: "Storage and interior joinery: wardrobes, cabinets, vanity units, shelves, storage fittings",
      },
    ],
  },
  {
    groupTitle: "6. Plumbing, Sanitation and Water Management",
    slug: "plumbing-sanitation-water-management",
    iconKey: "faFaucetDrip",
    accentColor: "cyan",
    isFeatured: true,
    order: 5,
    items: [
      {
        category: "Water supply pipes and fittings",
        products: "CPVC, PPR, HDPE, GI pipes, elbows, tees, couplers",
        query: "Water supply pipes and fittings: CPVC, PPR, HDPE, GI pipes, elbows, tees, couplers",
      },
      {
        category: "Drainage and sewerage",
        products: "SWR pipes, underground drainage pipes, traps, inspection chambers, manhole covers",
        query: "Drainage and sewerage: SWR pipes, underground drainage pipes, traps, inspection chambers, manhole covers",
      },
      {
        category: "Valves and plumbing accessories",
        products: "Ball valves, gate valves, check valves, strainers, water meters",
        query: "Valves and plumbing accessories: ball valves, gate valves, check valves, strainers, water meters",
      },
      {
        category: "Bathroom sanitaryware",
        products: "Water closets, washbasins, urinals, cisterns, concealed flush tanks",
        query: "Bathroom sanitaryware: water closets, washbasins, urinals, cisterns, concealed flush tanks",
      },
      {
        category: "Bathroom fittings",
        products: "Faucets, mixers, showers, floor drains, towel rails, grab bars",
        query: "Bathroom fittings: faucets, mixers, showers, floor drains, towel rails, grab bars",
      },
      {
        category: "Water storage",
        products: "Underground tanks, overhead tanks, sectional tanks, level indicators",
        query: "Water storage: underground tanks, overhead tanks, sectional tanks, level indicators",
      },
      {
        category: "Pumps and pressure systems",
        products: "Borewell, transfer, booster, sewage and sump pumps",
        query: "Pumps and pressure systems: borewell, transfer, booster, sewage and sump pumps",
      },
      {
        category: "Water treatment",
        products: "Water filters, softeners, commercial RO systems, dosing systems",
        query: "Water treatment: water filters, softeners, commercial RO systems, dosing systems",
      },
      {
        category: "Sewage treatment",
        products: "Packaged STP systems, tanks, blowers, diffusers, filter presses",
        query: "Sewage treatment: packaged STP systems, tanks, blowers, diffusers, filter presses",
      },
      {
        category: "Rainwater harvesting",
        products: "Collection filters, recharge modules, storage systems, first flush devices",
        query: "Rainwater harvesting: collection filters, recharge modules, storage systems, first flush devices",
      },
      {
        category: "Hot water systems",
        products: "Electric geysers, solar water heaters, heat pump water heaters",
        query: "Hot water systems: electric geysers, solar water heaters, heat pump water heaters",
      },
    ],
  },
  {
    groupTitle: "7. Electrical, Lighting and Energy",
    slug: "electrical-lighting-energy",
    iconKey: "faPlugCircleBolt",
    accentColor: "violet",
    isFeatured: true,
    order: 6,
    items: [
      {
        category: "Electrical cables and wiring",
        products: "House wires, power cables, flexible cables, armoured cables",
        query: "Electrical cables and wiring: house wires, power cables, flexible cables, armoured cables",
      },
      {
        category: "Cable management",
        products: "Conduits, junction boxes, cable trays, cable ladders, trunking",
        query: "Cable management: conduits, junction boxes, cable trays, cable ladders, trunking",
      },
      {
        category: "Switches and distribution",
        products: "Switches, sockets, distribution boards, MCBs, RCCBs, RCBOs",
        query: "Switches and distribution: switches, sockets, distribution boards, MCBs, RCCBs, RCBOs",
      },
      {
        category: "Power distribution equipment",
        products: "Transformers, HT panels, LT panels, busducts, metering panels",
        query: "Power distribution equipment: transformers, HT panels, LT panels, busducts, metering panels",
      },
      {
        category: "Earthing and lightning protection",
        products: "Earth electrodes, earthing strips, earth pits, lightning arresters",
        query: "Earthing and lightning protection: earth electrodes, earthing strips, earth pits, lightning arresters",
      },
      {
        category: "Indoor lighting",
        products: "LED bulbs, panels, downlights, battens, spotlights",
        query: "Indoor lighting: LED bulbs, panels, downlights, battens, spotlights",
      },
      {
        category: "Outdoor lighting",
        products: "Streetlights, garden lights, bollard lights, facade lights, floodlights",
        query: "Outdoor lighting: streetlights, garden lights, bollard lights, facade lights, floodlights",
      },
      {
        category: "Backup power",
        products: "Diesel generators, inverters, UPS systems, batteries",
        query: "Backup power: diesel generators, inverters, UPS systems, batteries",
      },
      {
        category: "Solar energy",
        products: "Solar panels, inverters, mounting structures, solar cables",
        query: "Solar energy: solar panels, inverters, mounting structures, solar cables",
      },
      {
        category: "EV charging",
        products: "EV chargers, charging pedestals, cables, load management equipment",
        query: "EV charging: EV chargers, charging pedestals, cables, load management equipment",
      },
    ],
  },
];
