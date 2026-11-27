export interface CodexFlashcardContent {
  readonly number: number;
  readonly front: string;
  readonly back: string;
  readonly citation?: string;
}

export interface CodexQuizOption {
  readonly letter: string;
  readonly text: string;
}

export interface CodexQuizQuestion {
  readonly number: number;
  readonly prompt: string;
  readonly options: readonly CodexQuizOption[];
  readonly correctAnswer?: string;
  readonly explanation?: string;
}

export interface CodexMarkdownTable {
  readonly headers: readonly string[];
  readonly rows: readonly (readonly string[])[];
}

interface MutableFlashcard {
  number: number;
  front: string;
  back: string;
  citation?: string;
}

interface MutableQuizQuestion {
  number: number;
  promptLines: string[];
  options: CodexQuizOption[];
  correctAnswer?: string;
  explanation?: string;
}

function parseMarkedValue(line: string, labels: readonly string[]): string | undefined {
  for (const label of labels) {
    const match = line.match(new RegExp(`^\\*\\*${label}:\\*\\*\\s*(.+)$`, 'iu'));
    if (match?.[1]) return match[1].trim();
  }
  return undefined;
}

export function parseCodexFlashcards(content: string): readonly CodexFlashcardContent[] {
  const cards: CodexFlashcardContent[] = [];
  let current: MutableFlashcard | null = null;

  const commit = () => {
    if (current?.front && current.back) {
      cards.push({
        number: current.number,
        front: current.front,
        back: current.back,
        ...(current.citation ? { citation: current.citation } : {}),
      });
    }
  };

  for (const line of content.split(/\r?\n/u)) {
    const heading = line.match(/^###\s+(?:Card|Flashcard|Cartão|Cartao)\s+(\d+)\b/iu);
    if (heading?.[1]) {
      commit();
      current = { number: Number(heading[1]), front: '', back: '' };
      continue;
    }
    if (!current) continue;

    const front = parseMarkedValue(line, ['Question', 'Pergunta']);
    if (front !== undefined) {
      current.front = front;
      continue;
    }
    const back = parseMarkedValue(line, ['Answer', 'Resposta']);
    if (back !== undefined) {
      current.back = back;
      continue;
    }
    const citation = line.match(
      /^\*(?:Citation|Citação|Citacao|Evidence(?:\s+Reference)?):\*\s*(.+?)\s*$/iu,
    );
    if (citation?.[1]) current.citation = citation[1].trim();
  }
  commit();
  return cards;
}

export function parseCodexQuiz(content: string): readonly CodexQuizQuestion[] {
  const questions: CodexQuizQuestion[] = [];
  let current: MutableQuizQuestion | null = null;

  const commit = () => {
    if (!current || current.promptLines.length === 0 || current.options.length === 0) return;
    questions.push({
      number: current.number,
      prompt: current.promptLines.join(' ').trim(),
      options: current.options,
      ...(current.correctAnswer ? { correctAnswer: current.correctAnswer } : {}),
      ...(current.explanation ? { explanation: current.explanation } : {}),
    });
  };

  for (const line of content.split(/\r?\n/u)) {
    const heading = line.match(/^###\s+(?:Question|Questão|Questao)\s+(\d+)\b/iu);
    if (heading?.[1]) {
      commit();
      current = { number: Number(heading[1]), promptLines: [], options: [] };
      continue;
    }
    if (!current) continue;

    const answer = line.match(
      /^\*(?:Correct\s+Answer|Answer|Gabarito):\s*([A-Z])\b(?:\s*[—–-]\s*(.*?))?\*?\s*$/iu,
    );
    if (answer?.[1]) {
      current.correctAnswer = answer[1].toUpperCase();
      const explanation = answer[2]?.replace(/\*\s*$/u, '').trim();
      if (explanation) current.explanation = explanation;
      continue;
    }

    const option = line.match(/^(?:[-*]\s*)?([A-Z])(?:\)|\.)\s+(.+)$/u);
    if (option?.[1] && option[2]) {
      current.options.push({
        letter: option[1].toUpperCase(),
        text: option[2].replace(/\s*\((?:Correct|Correta)\)\s*$/iu, '').trim(),
      });
      continue;
    }

    const trimmed = line.trim();
    if (trimmed && trimmed !== '---' && current.options.length === 0) {
      current.promptLines.push(trimmed);
    }
  }
  commit();
  return questions;
}

function splitMarkdownTableRow(line: string): readonly string[] {
  const cells: string[] = [];
  let value = '';
  let escaped = false;
  const trimmed = line.trim().replace(/^\|/u, '').replace(/\|$/u, '');

  for (const character of trimmed) {
    if (escaped) {
      value += character === '|' ? '|' : `\\${character}`;
      escaped = false;
    } else if (character === '\\') {
      escaped = true;
    } else if (character === '|') {
      cells.push(value.trim());
      value = '';
    } else {
      value += character;
    }
  }
  if (escaped) value += '\\';
  cells.push(value.trim());
  return cells;
}

export function parseCodexMarkdownTable(content: string): CodexMarkdownTable | null {
  const parsedRows = content
    .split(/\r?\n/u)
    .filter((line) => /^\s*\|.*\|\s*$/u.test(line))
    .map(splitMarkdownTableRow)
    .filter((row) => !row.every((cell) => /^:?-{3,}:?$/u.test(cell)));

  const [headers, ...rows] = parsedRows;
  if (!headers || headers.length === 0 || headers.every((cell) => !cell)) return null;
  return { headers, rows };
}
