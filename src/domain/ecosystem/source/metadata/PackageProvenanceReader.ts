import fs from 'node:fs';
import path from 'node:path';

export type PackageProvenance = {
  readonly publisher: string | null;
  readonly name: string | null;
  readonly version: string | null;
};

export class PackageProvenanceReader {
  public static readProvenance(packageDir: string): PackageProvenance {
    const fromPackageJson = this.readFromPackageJson(packageDir);
    if (fromPackageJson.publisher) return fromPackageJson;

    const fromPluginJson = this.readFromPluginJson(packageDir);
    if (fromPluginJson.publisher) return fromPluginJson;

    const fromSkillMd = this.readFromSkillMd(packageDir);
    if (fromSkillMd.publisher) return fromSkillMd;

    return { publisher: null, name: null, version: null };
  }

  private static readFromPackageJson(dir: string): PackageProvenance {
    const pkgPath = path.join(dir, 'package.json');
    if (!fs.existsSync(pkgPath)) return { publisher: null, name: null, version: null };

    try {
      const content = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
      const publisher = content.publisher || (typeof content.author === 'string' ? content.author : content.author?.name);
      return {
        publisher: publisher ? String(publisher).trim() : null,
        name: content.name ? String(content.name).trim() : null,
        version: content.version ? String(content.version).trim() : null,
      };
    } catch {
      return { publisher: null, name: null, version: null };
    }
  }

  private static readFromPluginJson(dir: string): PackageProvenance {
    const pluginPath = path.join(dir, 'plugin.json');
    if (!fs.existsSync(pluginPath)) return { publisher: null, name: null, version: null };

    try {
      const content = JSON.parse(fs.readFileSync(pluginPath, 'utf8'));
      const publisher = content.publisher || content.author;
      return {
        publisher: publisher ? String(publisher).trim() : null,
        name: content.name || content.id ? String(content.name || content.id).trim() : null,
        version: content.version ? String(content.version).trim() : null,
      };
    } catch {
      return { publisher: null, name: null, version: null };
    }
  }

  private static readFromSkillMd(dir: string): PackageProvenance {
    const skillPath = path.join(dir, 'SKILL.md');
    if (!fs.existsSync(skillPath)) return { publisher: null, name: null, version: null };

    try {
      const text = fs.readFileSync(skillPath, 'utf8');
      const frontmatterMatch = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
      if (!frontmatterMatch) return { publisher: null, name: null, version: null };

      const lines = frontmatterMatch[1].split(/\r?\n/);
      let publisher: string | null = null;
      let name: string | null = null;

      for (const line of lines) {
        const colonIdx = line.indexOf(':');
        if (colonIdx === -1) continue;
        const key = line.slice(0, colonIdx).trim().toLowerCase();
        const val = line.slice(colonIdx + 1).trim();

        if (key === 'publisher' || key === 'author') publisher = val;
        if (key === 'name') name = val;
      }

      return { publisher, name, version: null };
    } catch {
      return { publisher: null, name: null, version: null };
    }
  }
}
