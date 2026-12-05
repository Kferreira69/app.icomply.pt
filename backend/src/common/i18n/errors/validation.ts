/*
 * The default messages of class-validator (and of the whitelist of the ValidationPipe). `{p}` is the property,
 * `{c}` the constraint. English is the source; nested ones arrive as "items.0.name must be a string", and those of
 * `each: true` as "each value in tags must be a string". Property names are the API's and are not translated.
 */
import type { Lang } from '../language';

type Other = Exclude<Lang, 'en'>;

export const VALIDATION: Record<string, Record<Other, string>> = {
  '{p} must be a string': { pt: '{p} tem de ser texto', es: '{p} debe ser un texto', fr: '{p} doit être un texte' },
  '{p} must be an email': { pt: '{p} tem de ser um email', es: '{p} debe ser un correo electrónico', fr: '{p} doit être une adresse e-mail' },
  '{p} should not be empty': { pt: '{p} não pode estar vazio', es: '{p} no puede estar vacío', fr: '{p} ne doit pas être vide' },
  '{p} must be a boolean value': { pt: '{p} tem de ser verdadeiro ou falso', es: '{p} debe ser verdadero o falso', fr: '{p} doit être vrai ou faux' },
  '{p} must be a number conforming to the specified constraints': { pt: '{p} tem de ser um número que respeite os limites definidos', es: '{p} debe ser un número que respete los límites definidos', fr: '{p} doit être un nombre respectant les contraintes définies' },
  '{p} must be an integer number': { pt: '{p} tem de ser um número inteiro', es: '{p} debe ser un número entero', fr: '{p} doit être un nombre entier' },
  '{p} must be a valid ISO 8601 date string': { pt: '{p} tem de ser uma data válida (ISO 8601)', es: '{p} debe ser una fecha válida (ISO 8601)', fr: '{p} doit être une date valide (ISO 8601)' },
  '{p} must be a UUID': { pt: '{p} tem de ser um identificador (UUID)', es: '{p} debe ser un identificador (UUID)', fr: '{p} doit être un identifiant (UUID)' },
  '{p} must be a URL address': { pt: '{p} tem de ser um endereço (URL)', es: '{p} debe ser una dirección (URL)', fr: '{p} doit être une adresse (URL)' },
  '{p} must be an array': { pt: '{p} tem de ser uma lista', es: '{p} debe ser una lista', fr: '{p} doit être une liste' },
  '{p} must be an object': { pt: '{p} tem de ser um objeto', es: '{p} debe ser un objeto', fr: '{p} doit être un objet' },
  '{p} must be one of the following values: {c}': { pt: '{p} tem de ser um destes valores: {c}', es: '{p} debe ser uno de estos valores: {c}', fr: '{p} doit être l’une des valeurs suivantes : {c}' },
  '{p} must be shorter than or equal to {c} characters': { pt: '{p} não pode ter mais de {c} caracteres', es: '{p} no puede tener más de {c} caracteres', fr: '{p} ne doit pas dépasser {c} caractères' },
  '{p} must be longer than or equal to {c} characters': { pt: '{p} tem de ter pelo menos {c} caracteres', es: '{p} debe tener al menos {c} caracteres', fr: '{p} doit comporter au moins {c} caractères' },
  '{p} must not be less than {c}': { pt: '{p} não pode ser inferior a {c}', es: '{p} no puede ser inferior a {c}', fr: '{p} ne doit pas être inférieur à {c}' },
  '{p} must not be greater than {c}': { pt: '{p} não pode ser superior a {c}', es: '{p} no puede ser superior a {c}', fr: '{p} ne doit pas être supérieur à {c}' },
  '{p} must contain no more than {c} elements': { pt: '{p} não pode ter mais de {c} elementos', es: '{p} no puede tener más de {c} elementos', fr: '{p} ne doit pas contenir plus de {c} éléments' },
  '{p} must be equal to {c}': { pt: '{p} tem de ser igual a {c}', es: '{p} debe ser igual a {c}', fr: '{p} doit être égal à {c}' },
  '{p} must match {c} regular expression': { pt: '{p} não tem o formato esperado ({c})', es: '{p} no tiene el formato esperado ({c})', fr: '{p} n’a pas le format attendu ({c})' },
  '{p} must be an ip address': { pt: '{p} tem de ser um endereço IP', es: '{p} debe ser una dirección IP', fr: '{p} doit être une adresse IP' },
  '{p} must not contain a NUL character': { pt: '{p} não pode conter o carácter nulo', es: '{p} no puede contener el carácter nulo', fr: '{p} ne doit pas contenir le caractère nul' },
  '{p} is too large or contains a NUL character': { pt: '{p} é demasiado grande ou contém o carácter nulo', es: '{p} es demasiado grande o contiene el carácter nulo', fr: '{p} est trop volumineux ou contient le caractère nul' },
  'property {p} should not exist': { pt: 'o campo {p} não é aceite', es: 'el campo {p} no se admite', fr: 'le champ {p} n’est pas accepté' },
  'nested property {p} must be either object or array': { pt: '{p} tem de ser um objeto ou uma lista', es: '{p} debe ser un objeto o una lista', fr: '{p} doit être un objet ou une liste' },
  'an unknown value was passed to the validate function': { pt: 'o pedido não tem um formato reconhecido', es: 'la petición no tiene un formato reconocido', fr: 'la requête n’a pas un format reconnu' },
};

const EACH: Record<Other, string> = { pt: 'cada valor: ', es: 'cada valor: ', fr: 'chaque valeur : ' };

const compiled = Object.entries(VALIDATION).map(([source, texts]) => {
  const names: string[] = [];
  const body = source.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{(\w)\}/g, (_, name) => {
    names.push(name);
    // a property name has no spaces; this is what keeps these patterns away from ordinary sentences
    return name === 'p' ? '([A-Za-z_$][\\w$]*)' : '([\\s\\S]+)';
  });
  return { regex: new RegExp(`^((?:[\\w$]+\\.)*)(each value in )?${body}$`), names, texts };
});

/** The translation of a class-validator message, or null when it is not one. */
export function translateValidation(message: string, lang: Lang): string | null {
  for (const { regex, names, texts } of compiled) {
    const match = regex.exec(message);
    if (!match) continue;
    if (lang === 'en') return message;
    const [, path, each, ...values] = match;
    return (each ? EACH[lang] : '') + texts[lang].replace(/\{(\w)\}/g, (_, name) => {
      const value = values[names.indexOf(name)];
      return name === 'p' ? path + value : value;
    });
  }
  return null;
}
