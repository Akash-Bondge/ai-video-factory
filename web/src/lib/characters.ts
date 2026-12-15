import type { Field } from "@/lib/versions";

export const CHARACTER_FIELDS: Field[] = [
  { key: "name", label: "Name" },
  { key: "description", label: "Description", long: true },
  { key: "physical_appearance", label: "Physical appearance", long: true },
  { key: "clothing", label: "Clothing", long: true },
  { key: "colour_details", label: "Colour details" },
  { key: "personality", label: "Personality", long: true },
  { key: "voice_profile", label: "Voice profile" },
  { key: "instructions", label: "Character-specific instructions", long: true },
];
