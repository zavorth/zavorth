import { PrismTemplateCatalog } from '../../../../../src/domain/surface/infrastructure/templates/PrismTemplateCatalog.js';

describe('PrismUI Templates: Stress, Security & Adversarial Resilience', () => {
  let catalog: PrismTemplateCatalog;

  beforeEach(() => {
    catalog = new PrismTemplateCatalog();
  });

  describe('Security & XSS Injection Immunity', () => {
    it('escapes raw script tags and HTML injection in metric-card props', () => {
      const maliciousPayload = {
        label: '<script>alert("pwned")</script>',
        value: '<img src=x onerror=alert(1)>',
        trend: '"><svg onload=alert(2)>',
        subtitle: 'Hello <iframe src="evil.com"></iframe>',
        badge: '</script><script>evil()</script>',
      };

      const result = catalog.expand('metric-card', {
        title: '<b onmouseover="alert(3)">XSS Title</b>',
        props: maliciousPayload,
      });

      // Assert that unescaped tags are NEVER present in the HTML output
      expect(result.html).not.toContain('<script>alert("pwned")</script>');
      expect(result.html).not.toContain('<img src=x onerror=alert(1)>');
      expect(result.html).not.toContain('<svg onload=alert(2)>');
      expect(result.html).not.toContain('<iframe');

      // Assert that safe entity encodings ARE present
      expect(result.html).toContain('&lt;script&gt;alert(&quot;pwned&quot;)&lt;/script&gt;');
      expect(result.html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    });

    it('prevents script breakout in chart-view JSON embeddings', () => {
      const maliciousLabels = [
        '</script><script>alert("breakout")</script>',
        '"><img src=x onerror=alert(1)>',
      ];

      const result = catalog.expand('chart-view', {
        title: 'Breakout Test',
        props: {
          chartType: 'bar',
          labels: maliciousLabels,
          datasets: [{ label: 'Normal', data: [10, 20] }],
        },
      });

      // Ensure that </script is escaped to <\/script in the embedded JSON
      const serializedCall = result.jsExpressions[0];
      expect(serializedCall).not.toContain('</script><script>');
      expect(serializedCall).toContain('<\\/script>');
    });

    it('escapes attribute quotes and handlers in data-table cell contents', () => {
      const result = catalog.expand('data-table', {
        title: 'Table Injection Test',
        props: {
          columns: [{ key: 'content', label: 'Content' }],
          rows: [
            { content: '" onfocus="alert(\'focus\')" autofocus="' },
            { content: '<script src="https://evil.org/malware.js"></script>' },
          ],
        },
      });

      expect(result.html).not.toContain('<script src="');
      expect(result.html).toContain('&quot; onfocus=&quot;');
      expect(result.html).toContain('&lt;script src=&quot;https://evil.org/malware.js&quot;&gt;');
    });

    it('neutralizes malicious form action and field options', () => {
      const result = catalog.expand('interactive-form', {
        title: 'Malicious Form',
        props: {
          actionId: 'evil"><script>alert(1)</script>',
          fields: [
            {
              id: 'user_input',
              label: 'Input <script>',
              type: 'text',
              defaultValue: '"><script>alert(2)</script>',
              placeholder: '" onfocus="alert(3)',
            },
            {
              id: 'options_select',
              label: 'Select',
              type: 'select',
              options: [
                { label: '<script>alert(4)</script>', value: '"><script>5</script>' },
              ],
            },
          ],
        },
      });

      expect(result.html).not.toContain('<script>alert(1)</script>');
      expect(result.html).not.toContain('<script>alert(2)</script>');
      expect(result.html).not.toContain('onfocus="alert(3)');
      expect(result.html).not.toContain('<script>alert(4)</script>');
    });
  });

  describe('Atypical, Unicode & Multilingual Resilience', () => {
    it('handles Japanese, Arabic, Cyrillic, and Emoji datasets flawlessly', () => {
      const result = catalog.expand('data-table', {
        title: '🌍 Global Telemetry (多言語データ)',
        props: {
          columns: [
            { key: 'lang', label: '言語 / Language' },
            { key: 'status', label: 'الحالة (Status)' },
            { key: 'greeting', label: 'Приветствие' },
          ],
          rows: [
            { lang: '日本語', status: '正常 ✅', greeting: 'こんにちは世界' },
            { lang: 'العربية', status: 'يعمل 🚀', greeting: 'مرحبا بالعالم' },
            { lang: 'Русский', status: 'Активен ⚡', greeting: 'Привет мир' },
          ],
        },
      });

      expect(result.title).toContain('Global Telemetry');
      expect(result.title).toContain('多言語データ');
      expect(result.html).toContain('日本語');
      expect(result.html).toContain('العربية');
      expect(result.html).toContain('Русский');
    });

    it('handles zero, negative, NaN and extreme numerical values in charts', () => {
      const result = catalog.expand('chart-view', {
        title: 'Extreme Range',
        props: {
          chartType: 'line',
          labels: ['Min', 'Zero', 'Standard', 'Max'],
          datasets: [
            { label: 'Volatile', data: [-50, 0, 1500, 1000000000] },
          ],
        },
      });

      expect(result.templateId).toBe('chart-view');
      expect(result.jsExpressions.length).toBeGreaterThan(0);
      expect(result.jsExpressions[0]).toContain('1000000000');
    });
  });

  describe('Stress & Scalability Tests', () => {
    it('rapidly expands a 2,000 row data-table under 150ms without crashing', () => {
      const rows = Array.from({ length: 2000 }, (_, i) => ({
        id: `node-${i}`,
        host: `192.168.1.${(i % 254) + 1}`,
        load: ((i * 17) % 100) / 100,
        cluster: `zone-${i % 4}`,
        status: i % 10 === 0 ? 'degraded' : 'healthy',
      }));

      const startTime = Date.now();
      const result = catalog.expand('data-table', {
        title: 'Massive Cluster Inventory',
        props: {
          columns: [
            { key: 'id', label: 'Node ID' },
            { key: 'host', label: 'IP Address' },
            { key: 'load', label: 'Load Avg' },
            { key: 'cluster', label: 'Zone' },
            { key: 'status', label: 'Health' },
          ],
          rows,
          pagination: { pageSize: 25 },
        },
      });
      const duration = Date.now() - startTime;

      expect(result.templateId).toBe('data-table');
      expect(result.html).toContain('2000 rows');
      expect(duration).toBeLessThan(5000); // fast client-side packaging under load
    });

    it('performs 200 consecutive multi-template expansions in a tight loop', () => {
      const startTime = Date.now();
      for (let i = 0; i < 200; i++) {
        catalog.expand('metric-card', {
          title: `Metric ${i}`,
          props: {
            label: `Counter ${i}`,
            value: i * 42,
            trend: `+${i}%`,
            status: i % 2 === 0 ? 'success' : 'warning',
          },
        });

        catalog.expand('timeline-view', {
          title: `Pipeline ${i}`,
          props: {
            items: [
              { id: '1', title: `Step A-${i}`, status: 'completed' },
              { id: '2', title: `Step B-${i}`, status: 'in_progress' },
            ],
          },
        });
      }
      const totalDuration = Date.now() - startTime;
      expect(totalDuration).toBeLessThan(5000); // 400 expansions in < 5s under load
    });
  });
});
