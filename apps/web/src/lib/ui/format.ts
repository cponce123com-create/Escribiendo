export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/u).filter(Boolean).slice(0, 2);

  if (parts.length === 0) {
    return "?";
  }

  return parts.map((part) => part[0]?.toLocaleUpperCase("es") ?? "").join("");
}

const DATE_TIME_FORMATTER = new Intl.DateTimeFormat("es-ES", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "America/Lima",
});

const DATE_FORMATTER = new Intl.DateTimeFormat("es-ES", {
  dateStyle: "long",
  timeZone: "America/Lima",
});

export function formatDateTime(value: Date): string {
  return DATE_TIME_FORMATTER.format(value);
}

export function formatDate(value: Date): string {
  return DATE_FORMATTER.format(value);
}

const CALENDAR_DATE_FORMATTER = new Intl.DateTimeFormat("es-ES", {
  dateStyle: "long",
  timeZone: "UTC",
});

/** Fecha elegida en un calendario: es un día, no un instante, y no se traslada de zona. */
export function formatCalendarDate(value: Date): string {
  return CALENDAR_DATE_FORMATTER.format(value);
}

export const WORKSPACE_ROLE_LABELS: Record<string, string> = {
  OWNER: "Propietario/a",
  ADMIN: "Administración",
  EDITOR: "Edición",
  AUTHOR: "Autoría",
  REVIEWER: "Lectura editorial",
};

export const USER_ROLE_LABELS: Record<string, string> = {
  SUPERADMIN: "Superadministración",
  ADMIN: "Administración",
  AUTHOR: "Autoría",
  EDITOR: "Edición",
  REVIEWER: "Lectura editorial",
};

export const BOOK_STATUS_LABELS: Record<string, string> = {
  DRAFT: "Borrador",
  IN_PROGRESS: "En escritura",
  REVIEW: "En revisión",
  COMPLETE: "Completo",
  ARCHIVED: "Archivado",
};

export const SECTION_TYPE_LABELS: Record<string, string> = {
  HALF_TITLE: "Portadilla editorial",
  TITLE_PAGE: "Portada interior",
  COPYRIGHT: "Página legal",
  DEDICATION: "Dedicatoria",
  EPIGRAPH: "Epígrafe",
  TABLE_OF_CONTENTS: "Índice",
  FOREWORD: "Prólogo del autor",
  PROLOGUE: "Prólogo",
  INTRODUCTION: "Introducción",
  PART: "Parte",
  CHAPTER: "Capítulo",
  SUBCHAPTER: "Subcapítulo",
  INTERLUDE: "Intermedio",
  EPILOGUE: "Epílogo",
  ACKNOWLEDGMENTS: "Agradecimientos",
  AUTHOR_NOTES: "Notas del autor",
  ABOUT_AUTHOR: "Sobre el autor",
  BIBLIOGRAPHY: "Bibliografía",
  GLOSSARY: "Glosario",
  APPENDIX: "Apéndice",
  OTHER_BOOKS: "Otros libros",
  CUSTOM: "Sección propia",
};

export const REVISION_REASON_LABELS: Record<string, string> = {
  AUTO: "Guardado automático",
  MANUAL: "Guardado manual",
  RESTORE: "Restauración",
  IMPORT: "Importación",
};

export const AUDIT_ACTION_LABELS: Record<string, string> = {
  AUTH_SETUP_COMPLETED: "Instalación completada",
  AUTH_REGISTERED: "Cuenta creada con estudio propio",
  AUTH_LOGIN_SUCCEEDED: "Inicio de sesión",
  AUTH_LOGOUT: "Cierre de sesión",
  AUTH_ACCOUNT_LOCKED: "Cuenta bloqueada temporalmente",
  AUTH_PASSWORD_CHANGED: "Contraseña actualizada",
  AUTH_PASSWORD_CHANGE_FAILED: "Intento de cambio de contraseña fallido",
  AUTH_PASSWORD_RESET_COMPLETED: "Contraseña restablecida",
  AUTH_PASSWORD_RESET_ISSUED_CLI: "Enlace de recuperación emitido",
  AUTH_OTHER_SESSIONS_REVOKED: "Otras sesiones cerradas",
  STRUCTURE_CHANGE: "Estructura del manuscrito actualizada",
  BOOK_CREATED: "Libro creado",
  BOOK_IMPORTED: "Libro importado",
  BOOK_UPDATED: "Datos del libro actualizados",
  BOOK_DELETED: "Libro enviado a la papelera",
  BOOK_STATUS_CHANGED: "Estado del libro actualizado",
  BOOK_ASSET_REGISTERED: "Imagen añadida al libro",
  BOOK_COVER_UPLOADED: "Portada subida",
  BOOK_COVER_CROP_UPDATED: "Encuadre de la portada actualizado",
  BOOK_COVER_DELETED: "Portada eliminada",
  BOOK_SHARE_CREATED: "Enlace de lectura creado",
  BOOK_SHARE_REVOKED: "Enlace de lectura anulado",
  BOOK_GLOSSARY_SYNCED: "Glosario actualizado en el manuscrito",
  BOOK_REVISION_RESTORED: "Versión anterior restaurada",
  BOOK_SEARCH_REPLACE: "Texto reemplazado en el manuscrito",
  BOOK_SECTION_CREATED: "Sección creada",
  BOOK_SECTION_SAVED: "Sección guardada",
  BOOK_SECTION_RENAMED: "Sección renombrada",
  BOOK_SECTION_MOVED: "Sección movida",
  BOOK_SECTION_OPTIONS_UPDATED: "Opciones de la sección actualizadas",
  BOOK_SECTION_DELETED: "Sección enviada a la papelera",
  CHARACTER_NAMES_VERIFIED_BIDIRECTIONALLY: "Nombres de personajes verificados",
  DEDICATION_UPDATED: "Diseño de la dedicatoria actualizado",
  DROP_CAP_UPDATED: "Letra capital actualizada",
  EXPORT_REQUESTED: "Exportación solicitada",
  LABORATORY_REVIEW_SAVED: "Revisión del laboratorio guardada",
  PRINT_COVER_PICTURE_UPDATED: "Imagen de la cubierta actualizada",
  LAYOUT_EDITION_UPDATED: "Maquetación actualizada",
  LAYOUT_PROFILE_CREATED: "Perfil de página creado",
  LAYOUT_PROFILE_UPDATED: "Perfil de página actualizado",
  LAYOUT_PROFILE_DELETED: "Perfil de página eliminado",
  LEGAL_TEMPLATE_UPDATED: "Página legal actualizada",
  TOC_TEMPLATE_UPDATED: "Diseño del índice actualizado",
  MODULAR_PLAN_UPDATED: "Plan del libro actualizado",
  NARRATIVE_PLANNING_UPDATED: "Planificación narrativa actualizada",
  REVIEW_BOOK_SUBMITTED: "Libro enviado a revisión",
  REVIEW_BOOK_APPROVED: "Libro aprobado",
  REVIEW_CHANGES_REQUESTED: "Cambios solicitados",
  REVIEW_COMMENT_CREATED: "Comentario añadido",
  REVIEW_COMMENT_RESOLVED: "Comentario resuelto",
  STORY_CHARACTER_ANALYSIS_QUEUED: "Análisis de personajes solicitado",
  STORY_CHARACTER_RELATION_SAVED: "Relación entre personajes guardada",
  STORY_CHARACTER_SUGGESTION_DISCARDED: "Sugerencia de personaje descartada",
  TEAM_COMMENT_ASSIGNED: "Comentario asignado",
  TEAM_SECTION_ASSIGNED: "Sección asignada",
  TEAM_INVITATION_CREATED: "Invitación creada",
  TEAM_INVITATION_ACCEPTED: "Invitación aceptada",
  TEAM_INVITATION_REVOKED: "Invitación revocada",
  TEAM_MEMBER_ROLE_CHANGED: "Rol de una persona actualizado",
  TEAM_MEMBER_REMOVED: "Acceso retirado a una persona",
  TEAM_WORKSPACE_SWITCHED: "Cambio de estudio",
  WRITING_BRIEF_SAVED: "Guía de escritura guardada",
  WRITING_GOAL_SET: "Objetivo de escritura fijado",
  WRITING_NOTE_CREATED: "Nota creada",
  WRITING_NOTE_DELETED: "Nota eliminada",
  BOOK_RESTORED: "Libro recuperado de la papelera",
  BOOK_SECTION_RESTORED: "Sección recuperada de la papelera",
  ACCOUNT_PROFILE_UPDATED: "Perfil actualizado",
  STORY_PLAN_ITEM_CREATED: "Idea de planificación creada",
  STORY_PLAN_ITEM_UPDATED: "Idea de planificación actualizada",
  STORY_PLAN_ITEM_STATUS_CHANGED: "Estado del plan actualizado",
  STORY_PLAN_ITEM_DELETED: "Idea de planificación eliminada",
  STORY_CHARACTER_CREATED: "Personaje creado",
  STORY_CHARACTER_UPDATED: "Personaje actualizado",
  STORY_CHARACTER_DELETED: "Personaje eliminado",
  STORY_CHARACTER_RESTORED: "Personaje recuperado",
  STORY_CHARACTERS_MERGED: "Personajes unidos",
  STORY_CAST_ROLES_APPLIED: "Papeles del reparto actualizados",
  STORY_WORLD_CREATED: "Mundo creado",
  STORY_WORLD_UPDATED: "Mundo actualizado",
  STORY_WORLD_DELETED: "Mundo eliminado",
};

export function auditActionLabel(action: string): string {
  return AUDIT_ACTION_LABELS[action] ?? action;
}

/** «1 sección», «2 secciones»: la cuenta con su nombre concordado. */
export function plural(count: number, one: string, many: string): string {
  return `${formatNumber(count)} ${count === 1 ? one : many}`;
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat("es-ES").format(value);
}

const PERCENT_FORMATTER = new Intl.NumberFormat("es-ES", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Formatea un porcentaje con la coma decimal española y dos decimales, que es
 * la precisión con la que se guarda el progreso del libro.
 */
export function formatPercent(value: number): string {
  return `${PERCENT_FORMATTER.format(value)}%`;
}

/**
 * Resume el agente de usuario para la lista de sesiones. No intenta ser un
 * detector de dispositivos exhaustivo; solo evita mostrar cadenas enormes.
 */
export function describeUserAgent(userAgent: string | null): string {
  if (!userAgent) {
    return "Dispositivo no identificado";
  }

  const browser = /Edg\//u.test(userAgent)
    ? "Edge"
    : /Firefox\//u.test(userAgent)
      ? "Firefox"
      : /Chrome\//u.test(userAgent)
        ? "Chrome"
        : /Safari\//u.test(userAgent)
          ? "Safari"
          : "Navegador";

  const system = /Windows/u.test(userAgent)
    ? "Windows"
    : /Android/u.test(userAgent)
      ? "Android"
      : /iPhone|iPad|iPod/u.test(userAgent)
        ? "iOS/iPadOS"
        : /Mac OS X|Macintosh/u.test(userAgent)
          ? "macOS"
          : /Linux/u.test(userAgent)
            ? "Linux"
            : "sistema desconocido";

  return `${browser} · ${system}`;
}
