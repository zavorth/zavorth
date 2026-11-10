// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../src/i18n/react';
import {
  ApprovalCard,
  Badge,
  Button,
  Card,
  CardBody,
  CardFooter,
  CardHeader,
  CardTitle,
  Input,
  Menu,
  MenuItem,
  Tooltip,
} from '../src/primitives';
import { click, hover, press, render } from './harness';

describe('Button', () => {
  it('renders its label and keeps the default type', async () => {
    const view = await render(<Button>Send</Button>);
    const button = view.container.querySelector('button');
    expect(button?.textContent).toBe('Send');
    expect(button?.getAttribute('type')).toBe('button');
    view.unmount();
  });

  it('blocks interaction while loading', async () => {
    const view = await render(<Button loading>Send</Button>);
    const button = view.container.querySelector('button');
    expect(button?.hasAttribute('disabled')).toBe(true);
    expect(button?.getAttribute('aria-busy')).toBe('true');
    view.unmount();
  });

  it('calls the handler when it is pressed', async () => {
    const onClick = vi.fn();
    const view = await render(<Button onClick={onClick}>Send</Button>);
    await click(view.container.querySelector('button')!);
    expect(onClick).toHaveBeenCalledTimes(1);
    view.unmount();
  });
});

describe('Card', () => {
  it('renders the title, the body and the footer', async () => {
    const view = await render(
      <Card>
        <CardHeader>
          <CardTitle>Effort</CardTitle>
        </CardHeader>
        <CardBody>High effort</CardBody>
        <CardFooter>
          <Button>Change</Button>
        </CardFooter>
      </Card>,
    );
    expect(view.container.querySelector('.zv-card__title')?.textContent).toBe('Effort');
    expect(view.container.querySelector('.zv-card__body')?.textContent).toBe('High effort');
    expect(view.container.querySelector('.zv-card__footer')).not.toBeNull();
    view.unmount();
  });
});

describe('Badge', () => {
  it('carries the tone in its class', async () => {
    const view = await render(<Badge tone="danger">Blocked</Badge>);
    expect(view.container.querySelector('.zv-badge--danger')?.textContent).toBe('Blocked');
    view.unmount();
  });
});

describe('Input', () => {
  it('ties the label to the control', async () => {
    const view = await render(<Input label="Workspace" />);
    const label = view.container.querySelector('label');
    const input = view.container.querySelector('input');
    expect(label?.getAttribute('for')).toBe(input?.getAttribute('id'));
    view.unmount();
  });

  it('marks the control invalid and replaces the description with the error', async () => {
    const view = await render(<Input label="Workspace" description="A folder" error="Required" />);
    const input = view.container.querySelector('input');
    expect(input?.getAttribute('aria-invalid')).toBe('true');
    expect(view.container.querySelector('.zv-input__error')?.textContent).toBe('Required');
    expect(view.container.querySelector('.zv-input__description')).toBeNull();
    view.unmount();
  });
});

describe('Menu', () => {
  it('opens on the trigger and closes on escape', async () => {
    const view = await render(
      <Menu trigger={(props) => <button {...props}>Open</button>}>
        <MenuItem>First</MenuItem>
      </Menu>,
    );
    const trigger = view.container.querySelector('button')!;
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(view.container.querySelector('[role="menu"]')).toBeNull();

    await click(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    const content = view.container.querySelector('[role="menu"]');
    expect(content).not.toBeNull();

    await press(content!, 'Escape');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    view.unmount();
  });

  it('runs the selection callback of the chosen item', async () => {
    const onSelect = vi.fn();
    const view = await render(
      <Menu defaultOpen trigger={(props) => <button {...props}>Open</button>}>
        <MenuItem onSelect={onSelect}>First</MenuItem>
      </Menu>,
    );
    await click(view.container.querySelector('[role="menuitem"]')!);
    expect(onSelect).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it('does not run the selection callback of a disabled item', async () => {
    const onSelect = vi.fn();
    const view = await render(
      <Menu defaultOpen trigger={(props) => <button {...props}>Open</button>}>
        <MenuItem disabled onSelect={onSelect}>
          First
        </MenuItem>
      </Menu>,
    );
    const item = view.container.querySelector('[role="menuitem"]')!;
    expect(item.getAttribute('aria-disabled')).toBe('true');
    await click(item);
    expect(onSelect).not.toHaveBeenCalled();
    view.unmount();
  });

  it('moves the focus with the arrow keys', async () => {
    const view = await render(
      <Menu defaultOpen trigger={(props) => <button {...props}>Open</button>}>
        <MenuItem>First</MenuItem>
        <MenuItem>Second</MenuItem>
      </Menu>,
    );
    const content = view.container.querySelector('[role="menu"]')!;
    await press(content, 'ArrowDown');
    expect(document.activeElement?.textContent).toBe('Second');
    await press(content, 'ArrowUp');
    expect(document.activeElement?.textContent).toBe('First');
    view.unmount();
  });
});

describe('ApprovalCard', () => {
  it('shows the command, the risk and the decision buttons', async () => {
    const onApprove = vi.fn();
    const onDeny = vi.fn();
    const view = await render(
      <I18nProvider locale="en">
        <ApprovalCard
          title="Run npm install"
          risk="high"
          command="npm install left-pad"
          reason="Adds a dependency"
          onApprove={onApprove}
          onDeny={onDeny}
        />
      </I18nProvider>,
    );
    expect(view.container.querySelector('.zv-approval-card__title')?.textContent).toBe('Run npm install');
    expect(view.container.querySelector('.zv-badge')?.textContent).toBe('High');
    expect(view.container.textContent).toContain('npm install left-pad');

    const buttons = Array.from(view.container.querySelectorAll('button'));
    await click(buttons.find((button) => button.textContent === 'Approve')!);
    await click(buttons.find((button) => button.textContent === 'Deny')!);
    expect(onApprove).toHaveBeenCalledTimes(1);
    expect(onDeny).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it('translates its own copy', async () => {
    const view = await render(
      <I18nProvider locale="pt">
        <ApprovalCard title="Executar" risk="critical" />
      </I18nProvider>,
    );
    expect(view.container.querySelector('.zv-badge')?.textContent).toBe('Crítico');
    view.unmount();
  });
});

describe('Tooltip', () => {
  it('appears when the pointer arrives', async () => {
    const view = await render(
      <Tooltip label="Choose a model">
        <button type="button">Model</button>
      </Tooltip>,
    );
    expect(view.container.querySelector('[role="tooltip"]')).toBeNull();
    await hover(view.container.querySelector('.zv-tooltip')!);
    expect(view.container.querySelector('[role="tooltip"]')?.textContent).toBe('Choose a model');
    view.unmount();
  });
});
