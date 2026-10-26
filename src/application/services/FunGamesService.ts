import { GeminiProvider } from '../../domain/providers/infrastructure/adapters/GeminiProvider.js';

type JokeGenerator = () => Promise<string | null>;

export class FunGamesService {
  private llm: GeminiProvider | null = null;
  private llmInitialized = false;
  private readonly jokeGenerator?: JokeGenerator;
  private lastJokeTime = 0;

  constructor(options: { jokeGenerator?: JokeGenerator } = {}) {
    this.jokeGenerator = options.jokeGenerator;
  }

  public rollDice(sides: number = 6): string {
    if (sides < 2) sides = 6;
    if (sides > 1000) sides = 1000;
    const result = Math.floor(Math.random() * sides) + 1;
    return `🎲 Rolled a d${sides} and got: **${result}**`;
  }

  public flipCoin(): string {
    const isHeads = Math.random() < 0.5;
    return isHeads ? '🪙 Landed on **Heads**!' : '🪙 Landed on **Tails**!';
  }

  public magic8Ball(question?: string): string {
    const answers = [
      'For sure.',
      'Looks like yes...',
      'My sources say no.',
      'Outlook not so good.',
      'Better not tell you now.',
      'Ask again later; I am busy conquering the world.',
      'Yes, definitely.',
      'Chances are zero.',
      'Only if you sell your soul.',
      'Hahahahaha... no.',
    ];
    const index = Math.floor(Math.random() * answers.length);
    const prefix = question ? `🎱 Answering your question...\n\n` : `🎱 The crystal ball says:\n\n`;
    return `${prefix}**${answers[index]}**`;
  }

  public russianRoulette(): string {
    const click = Math.random() < (1 / 6);
    if (click) {
      return `🔫 *CLICK* ? **BAM!** You d-d-died. The group will not miss you.`;
    }
    return `🔫 *Click* ? Phew. You survived. Pass the gun.`;
  }

  public async tellAJoke(): Promise<string> {
    const now = Date.now();
    if (now - this.lastJokeTime < 10000) {
      return 'No use forcing it. My humor needs to recharge. Try again in about 10 seconds.';
    }
    this.lastJokeTime = now;

    const generatedJoke = await this.generateJoke().catch(() => null);
    if (generatedJoke) {
      return generatedJoke.trim();
    }

    return this.getFallbackJoke();
  }

  private async generateJoke(): Promise<string | null> {
    if (this.jokeGenerator) {
      return this.jokeGenerator();
    }

    const llm = this.getLlm();
    if (!llm) {
      return null;
    }

    const response = await llm.chat([
      {
        role: 'user',
        content:
          'You are a sarcastic and slightly dark bot named Zavorth. Tell a very short and funny joke about technology, programming, or global domination. Only the joke.',
      },
    ]);

    return response.content || null;
  }

  private getLlm(): GeminiProvider | null {
    if (this.llmInitialized) {
      return this.llm;
    }

    this.llmInitialized = true;

    try {
      this.llm = new GeminiProvider();
    } catch (error: unknown) {this.llm = null;
    }

    return this.llm;
  }

  private getFallbackJoke(): string {
    const jokes = [
      'I was going to tell a joke about microservices, but it depends on 14 other jokes to work.',
      'My code has no bugs. It has features that refuse to be understood.',
      'Conquering the world in JavaScript seemed bad... until I saw the build break on Friday.',
      'The server crashed for mysterious reasons. We call that suspense-oriented architecture.',
      'AI did not steal my job. It inherited my backlog.',
    ];

    return jokes[Math.floor(Math.random() * jokes.length)];
  }
}
