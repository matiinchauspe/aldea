/** No two share their first two letters, so the avatars of two agents with different names read apart. */
export const NAMES = [
  "Abel", "Bruno", "Carla", "Dario", "Elena", "Fabio", "Gala", "Hugo", "Irma", "Joel",
  "Kira", "Lucas", "Mara", "Nico", "Olga", "Pablo", "Quim", "Rosa", "Saul", "Tania",
  "Ulises", "Vera", "Waldo", "Ximena", "Yago", "Zoe", "Alba", "Beto", "Cleo", "Edu",
  "Flor", "Hilda", "Ivo", "Juana", "Karl", "Lola", "Nora", "Oscar", "Pia", "Raul",
  "Silvia", "Teo", "Uma", "Vito", "Zaira", "Cora", "Dina", "Emma", "Fidel", "Gina",
  "Hana", "Ines", "Lia", "Nadia", "Omar", "Tomas", "Ugo", "Vania", "Wilma", "Yuri",
  "Zeta", "Anibal", "Bianca", "Celia", "Eva", "Franco", "Greta", "Hector", "Kevin", "Nelly",
  "Ofelia", "Pedro", "Rita", "Thiago", "Ursula", "Xavier", "Yolanda", "Zulema", "Dora", "Enzo",
  "Gema", "Isis", "Jano", "Mirta", "Sofia", "Kora", "Orla", "Renzo", "Tito", "Wen",
  "Aura", "Bodo", "Cris", "Gus", "Leo", "Muna", "Ona", "Pol", "Rufo", "Sven",
] as const;

export function nameFor(id: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) hash = Math.imul(hash ^ id.charCodeAt(i), 0x01000193);
  return NAMES[(hash >>> 0) % NAMES.length]!;
}
