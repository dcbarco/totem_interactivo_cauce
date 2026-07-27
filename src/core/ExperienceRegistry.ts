// ===========================================================================
// ExperienceRegistry.ts — registro central de experiencias disponibles
//
// Permite registrar fábricas de experiencias por id, instanciar una por id y
// listar las disponibles. Se registran fábricas (no instancias) para crear una
// experiencia nueva y limpia cada vez que se monta.
// ===========================================================================

import type { Experience } from './types.ts';

// Fábrica que crea una instancia nueva de una experiencia.
export type ExperienceFactory = () => Experience;

interface RegistryEntry {
  id: string;
  displayName: string;
  factory: ExperienceFactory;
}

export class ExperienceRegistry {
  private readonly entries = new Map<string, RegistryEntry>();

  // Registra una experiencia por su id. Si el id ya existe, lo sobrescribe.
  register(id: string, displayName: string, factory: ExperienceFactory): void {
    this.entries.set(id, { id, displayName, factory });
  }

  // Crea una instancia nueva de la experiencia con el id dado.
  create(id: string): Experience | null {
    const entry = this.entries.get(id);
    return entry ? entry.factory() : null;
  }

  has(id: string): boolean {
    return this.entries.has(id);
  }

  // Lista los metadatos de todas las experiencias registradas.
  list(): ReadonlyArray<{ id: string; displayName: string }> {
    return [...this.entries.values()].map(({ id, displayName }) => ({ id, displayName }));
  }
}
