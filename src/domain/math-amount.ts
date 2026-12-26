/**
 * Evaluador aritmético seguro sin eval() para montos como
 * "22*14+60", "18*2*12", "(1200+150)/2". Soporta +, -, *, /, ×, ÷ y paréntesis.
 * Retorna céntimos enteros para evitar errores de punto flotante.
 */

export interface AmountEvalResult {
  valid: boolean;
  cents: number | null;
  isExpression: boolean;
  normalizedExpression: string;
  error: string | null;
}

type Token =
  | { type: "num"; value: number }
  | { type: "op"; value: "+" | "-" | "*" | "/" }
  | { type: "lparen" }
  | { type: "rparen" };

function normalizeNumericSeparators(input: string): string {
  // Retira comas usadas como separador de miles (ej. 1,200 o 1,200.50) antes de tratar comas decimales (ej. 45,50).
  const withoutThousands = input.replace(
    /(?<![0-9.])([1-9]\d{0,2}(?:,\d{3})+)(?![0-9,])/g,
    (match) => match.replaceAll(",", ""),
  );
  return withoutThousands.replaceAll(",", ".");
}

function tokenize(input: string): Token[] | null {
  const clean = normalizeNumericSeparators(
    input
      .replaceAll("×", "*")
      .replaceAll("÷", "/")
      .replaceAll(/\s+/g, ""),
  );

  if (!clean) return [];
  const tokens: Token[] = [];
  let i = 0;

  while (i < clean.length) {
    const ch = clean[i];
    if ((ch >= "0" && ch <= "9") || ch === ".") {
      const start = i;
      let dots = 0;
      while (i < clean.length && ((clean[i] >= "0" && clean[i] <= "9") || clean[i] === ".")) {
        if (clean[i] === ".") dots++;
        i++;
      }
      if (dots > 1) return null;
      const numStr = clean.slice(start, i);
      if (numStr === ".") return null;
      tokens.push({ type: "num", value: Number(numStr) });
      continue;
    }
    if (ch === "+" || ch === "-" || ch === "*" || ch === "/") {
      tokens.push({ type: "op", value: ch });
      i++;
      continue;
    }
    if (ch === "(") {
      tokens.push({ type: "lparen" });
      i++;
      continue;
    }
    if (ch === ")") {
      tokens.push({ type: "rparen" });
      i++;
      continue;
    }
    return null;
  }
  return tokens;
}

export function formatExpressionPretty(raw: string): string {
  return raw
    .trim()
    .replaceAll(/\s+/g, "")
    .replaceAll("*", " × ")
    .replaceAll("/", " ÷ ")
    .replaceAll("+", " + ")
    .replaceAll("-", " - ")
    .replaceAll("×", " × ")
    .replaceAll("÷", " ÷ ")
    .replaceAll(/\s+/g, " ")
    .trim();
}

export function evaluateAmountInput(raw: string): AmountEvalResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return {
      valid: false,
      cents: null,
      isExpression: false,
      normalizedExpression: "",
      error: null,
    };
  }

  const hasOp = /[+\-*/×÷()]/.test(trimmed);
  const tokens = tokenize(trimmed);
  if (!tokens || tokens.length === 0) {
    return {
      valid: false,
      cents: null,
      isExpression: hasOp,
      normalizedExpression: trimmed,
      error: "Usa solo números y + - × ÷ ( )",
    };
  }

  let pos = 0;
  let divByZero = false;

  function peek(): Token | undefined {
    return tokens![pos];
  }

  function parseExpression(): number | null {
    let left = parseTerm();
    if (left === null) return null;
    while (peek()?.type === "op" && (peek() as { value: string }).value.match(/^[+-]$/)) {
      const op = (tokens![pos++] as { type: "op"; value: "+" | "-" }).value;
      const right = parseTerm();
      if (right === null) return null;
      left = op === "+" ? left + right : left - right;
    }
    return left;
  }

  function parseTerm(): number | null {
    let left = parseFactor();
    if (left === null) return null;
    while (peek()?.type === "op" && (peek() as { value: string }).value.match(/^[*/]$/)) {
      const op = (tokens![pos++] as { type: "op"; value: "*" | "/" }).value;
      const right = parseFactor();
      if (right === null) return null;
      if (op === "/") {
        if (right === 0) {
          divByZero = true;
          return null;
        }
        left = left / right;
      } else {
        left = left * right;
      }
    }
    return left;
  }

  function parseFactor(): number | null {
    const t = peek();
    if (!t) return null;
    if (t.type === "op" && (t.value === "+" || t.value === "-")) {
      pos++;
      const inner = parseFactor();
      if (inner === null) return null;
      return t.value === "-" ? -inner : inner;
    }
    if (t.type === "num") {
      pos++;
      return t.value;
    }
    if (t.type === "lparen") {
      pos++;
      const val = parseExpression();
      if (val === null || peek()?.type !== "rparen") return null;
      pos++;
      return val;
    }
    return null;
  }

  const result = parseExpression();
  if (divByZero) {
    return {
      valid: false,
      cents: null,
      isExpression: true,
      normalizedExpression: trimmed,
      error: "No se puede dividir entre 0",
    };
  }
  if (result === null || pos !== tokens.length || !Number.isFinite(result)) {
    return {
      valid: false,
      cents: null,
      isExpression: hasOp,
      normalizedExpression: trimmed,
      error: "Completa la operación",
    };
  }
  if (result < 0) {
    return {
      valid: false,
      cents: null,
      isExpression: hasOp,
      normalizedExpression: trimmed,
      error: "El monto no puede ser negativo",
    };
  }

  return {
    valid: true,
    cents: Math.round(result * 100),
    isExpression: hasOp,
    normalizedExpression: trimmed.replaceAll(/\s+/g, ""),
    error: null,
  };
}
