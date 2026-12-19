"use client";

import React from "react";
import { config, IconDefinition } from "@fortawesome/fontawesome-svg-core";
import "@fortawesome/fontawesome-svg-core/styles.css";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faHelmetSafety,
  faTrowelBricks,
  faDoorOpen,
  faPaintRoller,
  faFaucetDrip,
  faPlugCircleBolt,
  faBuilding,
  faCity,
  faWarehouse,
  faIndustry,
  faHammer,
  faWrench,
  faScrewdriverWrench,
  faToolbox,
  faGears,
  faTruckPickup,
  faTruck,
  faCompassDrafting,
  faRulerCombined,
  faLayerGroup,
  faCubes,
  faCube,
  faBorderAll,
  faCouch,
  faBath,
  faShower,
  faFireFlameCurved,
  faFan,
  faWind,
  faLightbulb,
  faSolarPanel,
  faChargingStation,
  faBolt,
  faShieldHalved,
  faVideo,
  faWifi,
  faStore,
  faTags,
  faBoxesStacked,
  faTree,
} from "@fortawesome/free-solid-svg-icons";

config.autoAddCss = false;

export interface FaIconCatalogEntry {
  key: string;
  label: string;
  icon: IconDefinition;
}

export const FA_ICON_CATALOG: FaIconCatalogEntry[] = [
  { key: "faHelmetSafety", label: "Safety & Structural", icon: faHelmetSafety },
  { key: "faTrowelBricks", label: "Masonry & Walls", icon: faTrowelBricks },
  { key: "faDoorOpen", label: "Doors & Exterior", icon: faDoorOpen },
  { key: "faPaintRoller", label: "Paint & Finishes", icon: faPaintRoller },
  { key: "faFaucetDrip", label: "Plumbing & Water", icon: faFaucetDrip },
  { key: "faPlugCircleBolt", label: "Electrical & Power", icon: faPlugCircleBolt },
  { key: "faBuilding", label: "Commercial Building", icon: faBuilding },
  { key: "faCity", label: "Urban Projects", icon: faCity },
  { key: "faWarehouse", label: "Warehouse & Steel", icon: faWarehouse },
  { key: "faIndustry", label: "Industrial Plant", icon: faIndustry },
  { key: "faCompassDrafting", label: "Architecture", icon: faCompassDrafting },
  { key: "faRulerCombined", label: "Design & Measure", icon: faRulerCombined },
  { key: "faLayerGroup", label: "Layers & Boards", icon: faLayerGroup },
  { key: "faCubes", label: "Blocks & Bricks", icon: faCubes },
  { key: "faCube", label: "Concrete & Precast", icon: faCube },
  { key: "faBorderAll", label: "Tiles & Flooring", icon: faBorderAll },
  { key: "faHammer", label: "Construction Work", icon: faHammer },
  { key: "faWrench", label: "Fittings & Tools", icon: faWrench },
  { key: "faScrewdriverWrench", label: "Hardware & Repair", icon: faScrewdriverWrench },
  { key: "faToolbox", label: "Contractor Kit", icon: faToolbox },
  { key: "faGears", label: "Machinery & Motors", icon: faGears },
  { key: "faTruckPickup", label: "Site Transport", icon: faTruckPickup },
  { key: "faTruck", label: "Bulk Logistics", icon: faTruck },
  { key: "faCouch", label: "Interiors & Joinery", icon: faCouch },
  { key: "faTree", label: "Timber & Wood", icon: faTree },
  { key: "faBath", label: "Sanitaryware", icon: faBath },
  { key: "faShower", label: "Bath Fittings", icon: faShower },
  { key: "faFireFlameCurved", label: "HVAC & Heating", icon: faFireFlameCurved },
  { key: "faFan", label: "Ventilation & Fans", icon: faFan },
  { key: "faWind", label: "Air Conditioning", icon: faWind },
  { key: "faLightbulb", label: "Indoor Lighting", icon: faLightbulb },
  { key: "faSolarPanel", label: "Solar Energy", icon: faSolarPanel },
  { key: "faChargingStation", label: "EV Charging", icon: faChargingStation },
  { key: "faBolt", label: "High Voltage", icon: faBolt },
  { key: "faShieldHalved", label: "Fire & Security", icon: faShieldHalved },
  { key: "faVideo", label: "CCTV & Surveillance", icon: faVideo },
  { key: "faWifi", label: "Smart Automation", icon: faWifi },
  { key: "faBoxesStacked", label: "Bulk Inventory", icon: faBoxesStacked },
  { key: "faStore", label: "Suppliers & Trade", icon: faStore },
  { key: "faTags", label: "General Category", icon: faTags },
];

const FA_ICON_MAP: Record<string, IconDefinition> = {
  ...Object.fromEntries(FA_ICON_CATALOG.map((entry) => [entry.key, entry.icon])),
  // Legacy Lucide name fallbacks so existing records still render cleanly
  Building2: faBuilding,
  Home: faTrowelBricks,
  Laptop: faPlugCircleBolt,
  Sparkles: faPaintRoller,
  Store: faStore,
  Tag: faTags,
  Tags: faTags,
};

export function resolveFontAwesomeIcon(iconKey?: string | null): IconDefinition {
  if (iconKey && FA_ICON_MAP[iconKey]) {
    return FA_ICON_MAP[iconKey];
  }
  return faTags;
}

export interface DynamicCategoryIconProps {
  iconKey?: string | null;
  className?: string;
}

export function FontAwesomeCategoryIcon({
  iconKey,
  className = "",
}: DynamicCategoryIconProps) {
  const iconDef = resolveFontAwesomeIcon(iconKey);
  return (
    <FontAwesomeIcon
      icon={iconDef}
      fixedWidth
      className={`text-[19px] sm:text-[21px] ${className}`}
      aria-hidden="true"
    />
  );
}
