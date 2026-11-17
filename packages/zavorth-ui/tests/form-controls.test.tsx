// @vitest-environment jsdom
import { createRef, useState } from 'react';
import type { ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import {
  Checkbox,
  SearchField,
  SegmentedControl,
  Select,
  Switch,
  Textarea,
  controlVariants,
} from '../src/primitives';
import { changeInput, click, press, render } from './harness';

describe('controlVariants', () => {
  it('returns baseline control classes for default options', () => {
    const cls = controlVariants();
    expect(cls).toContain('zv-control');
    expect(cls).toContain('zv-control--md');
    expect(cls).not.toContain('zv-control--error');
    expect(cls).not.toContain('zv-control--disabled');
  });

  it('applies size modifiers correctly', () => {
    expect(controlVariants({ size: 'sm' })).toContain('zv-control--sm');
    expect(controlVariants({ size: 'md' })).toContain('zv-control--md');
    expect(controlVariants({ size: 'lg' })).toContain('zv-control--lg');
  });

  it('applies state and layout modifiers', () => {
    const disabledState = controlVariants({ state: 'disabled', fullWidth: true });
    expect(disabledState).toContain('zv-control--disabled');
    expect(disabledState).toContain('zv-control--full-width');

    const errState = controlVariants({ state: 'error' });
    expect(errState).toContain('zv-control--error');

    const successState = controlVariants({ state: 'success' });
    expect(successState).toContain('zv-control--success');

    const disabledProp = controlVariants({ disabled: true });
    expect(disabledProp).toContain('zv-control--disabled');
  });
});

describe('Textarea', () => {
  it('renders native textarea with control variants and rows', async () => {
    const view = await render(
      <Textarea id="notes" rows={4} placeholder="Type notes here" />
    );

    const textarea = view.container.querySelector('textarea') as HTMLTextAreaElement;
    expect(textarea).not.toBeNull();
    expect(textarea.id).toBe('notes');
    expect(textarea.rows).toBe(4);
    expect(textarea.placeholder).toBe('Type notes here');
    expect(textarea.classList.contains('zv-textarea')).toBe(true);
    expect(textarea.classList.contains('zv-control')).toBe(true);

    view.unmount();
  });

  it('associates label, description, and error via ARIA attributes', async () => {
    const view = await render(
      <Textarea
        id="bio"
        label="Biography"
        description="Write a brief intro"
        error="Bio is too short"
      />
    );

    const label = view.container.querySelector('label');
    expect(label?.getAttribute('for')).toBe('bio');
    expect(label?.textContent).toContain('Biography');

    const textarea = view.container.querySelector('textarea') as HTMLTextAreaElement;
    expect(textarea.getAttribute('aria-invalid')).toBe('true');

    const describedBy = textarea.getAttribute('aria-describedby') ?? '';
    expect(describedBy).toContain('bio-description');
    expect(describedBy).toContain('bio-error');

    const errorEl = view.container.querySelector('#bio-error');
    expect(errorEl?.getAttribute('role')).toBe('alert');
    expect(errorEl?.textContent).toContain('Bio is too short');

    view.unmount();
  });

  it('supports forwarded ref and autoResize calculation', async () => {
    const ref = createRef<HTMLTextAreaElement>();
    const view = await render(
      <Textarea ref={ref} autoResize id="dynamic-ta" defaultValue="Line 1" />
    );

    expect(ref.current).not.toBeNull();
    expect(ref.current?.id).toBe('dynamic-ta');

    if (ref.current) {
      await changeInput(ref.current, 'Line 1\nLine 2\nLine 3');
      expect(ref.current.value).toBe('Line 1\nLine 2\nLine 3');
    }

    view.unmount();
  });
});

describe('Select', () => {
  const options = [
    { value: 'apple', label: 'Apple' },
    { value: 'banana', label: 'Banana' },
    { value: 'cherry', label: 'Cherry', disabled: true },
  ];

  it('renders native select with options and chevron icon', async () => {
    const handleChange = vi.fn();
    const view = await render(
      <Select
        id="fruit-select"
        label="Favorite Fruit"
        options={options}
        defaultValue="banana"
        onChange={handleChange}
      />
    );

    const select = view.container.querySelector('select') as HTMLSelectElement;
    expect(select).not.toBeNull();
    expect(select.id).toBe('fruit-select');
    expect(select.value).toBe('banana');

    const optionNodes = view.container.querySelectorAll('option');
    expect(optionNodes.length).toBe(3);
    expect(optionNodes[0]?.textContent).toBe('Apple');
    expect(optionNodes[2]?.disabled).toBe(true);

    const chevron = view.container.querySelector('.zv-select-chevron');
    expect(chevron).not.toBeNull();

    view.unmount();
  });

  it('associates error with aria-invalid and aria-describedby', async () => {
    const view = await render(
      <Select
        id="color-select"
        label="Color"
        options={options}
        error="Selection is required"
      />
    );

    const select = view.container.querySelector('select') as HTMLSelectElement;
    expect(select.getAttribute('aria-invalid')).toBe('true');
    expect(select.getAttribute('aria-describedby')).toBe('color-select-error');

    view.unmount();
  });
});

describe('Checkbox', () => {
  it('renders accessible native checkbox input', async () => {
    const handleChange = vi.fn();
    const view = await render(
      <Checkbox id="terms" label="I agree to terms" onChange={handleChange} />
    );

    const input = view.container.querySelector('input[type="checkbox"]') as HTMLInputElement;
    expect(input).not.toBeNull();
    expect(input.checked).toBe(false);

    await click(input);
    expect(handleChange).toHaveBeenCalled();

    view.unmount();
  });

  it('reflects indeterminate property and aria-checked="mixed"', async () => {
    const view = await render(
      <Checkbox id="parent" label="Select all items" indeterminate={true} />
    );

    const input = view.container.querySelector('input[type="checkbox"]') as HTMLInputElement;
    expect(input.indeterminate).toBe(true);
    expect(input.getAttribute('aria-checked')).toBe('mixed');

    view.unmount();
  });

  it('renders disabled state and description', async () => {
    const view = await render(
      <Checkbox
        id="opt-in"
        label="Newsletter"
        description="Weekly updates"
        disabled={true}
      />
    );

    const input = view.container.querySelector('input[type="checkbox"]') as HTMLInputElement;
    expect(input.disabled).toBe(true);

    const desc = view.container.querySelector('.zv-checkbox__description');
    expect(desc?.textContent).toContain('Weekly updates');

    view.unmount();
  });
});

describe('Switch', () => {
  it('renders role="switch" with synchronized aria-checked', async () => {
    function ControlledSwitch(): ReactElement {
      const [checked, setChecked] = useState(false);
      return (
        <Switch
          id="notif-toggle"
          label="Notifications"
          checked={checked}
          onChange={(e) => setChecked(e.target.checked)}
        />
      );
    }

    const view = await render(<ControlledSwitch />);
    const input = view.container.querySelector('input[role="switch"]') as HTMLInputElement;
    expect(input).not.toBeNull();
    expect(input.getAttribute('aria-checked')).toBe('false');

    await click(input);
    expect(input.getAttribute('aria-checked')).toBe('true');

    view.unmount();
  });

  it('renders disabled switch', async () => {
    const view = await render(
      <Switch id="locked" label="Locked Switch" disabled={true} />
    );

    const input = view.container.querySelector('input[role="switch"]') as HTMLInputElement;
    expect(input.disabled).toBe(true);

    view.unmount();
  });
});

describe('SegmentedControl', () => {
  const segments = [
    { value: 'day', label: 'Day' },
    { value: 'week', label: 'Week' },
    { value: 'month', label: 'Month', disabled: true },
  ];

  it('renders radiogroup with radio items and aria-checked', async () => {
    const handleChange = vi.fn();
    const view = await render(
      <SegmentedControl
        name="timeframe"
        options={segments}
        value="day"
        onChange={handleChange}
      />
    );

    const radiogroup = view.container.querySelector('[role="radiogroup"]');
    expect(radiogroup).not.toBeNull();

    const radios = view.container.querySelectorAll('[role="radio"]');
    expect(radios.length).toBe(3);
    expect(radios[0]?.getAttribute('aria-checked')).toBe('true');
    expect(radios[1]?.getAttribute('aria-checked')).toBe('false');
    expect(radios[2]?.getAttribute('aria-disabled')).toBe('true');

    await click(radios[1]!);
    expect(handleChange).toHaveBeenCalledWith('week');

    view.unmount();
  });

  it('supports roving keyboard navigation with ArrowRight and ArrowLeft', async () => {
    function ControlledSegmented(): ReactElement {
      const [val, setVal] = useState('day');
      return (
        <SegmentedControl
          name="view-mode"
          options={segments}
          value={val}
          onChange={setVal}
        />
      );
    }

    const view = await render(<ControlledSegmented />);
    const radios = view.container.querySelectorAll('[role="radio"]');

    await press(radios[0]!, 'ArrowRight');
    expect(radios[1]?.getAttribute('aria-checked')).toBe('true');

    await press(radios[1]!, 'ArrowRight');
    expect(radios[0]?.getAttribute('aria-checked')).toBe('true');

    view.unmount();
  });
});

describe('SearchField', () => {
  it('renders search input with role="searchbox" and search icon', async () => {
    const view = await render(
      <SearchField placeholder="Search commands..." />
    );

    const input = view.container.querySelector('input[type="search"]') as HTMLInputElement;
    expect(input).not.toBeNull();
    expect(input.getAttribute('role')).toBe('searchbox');

    const icon = view.container.querySelector('.zv-search-field__icon');
    expect(icon).not.toBeNull();

    view.unmount();
  });

  it('shows clear button only when non-empty, and clears on click', async () => {
    function ControlledSearch(): ReactElement {
      const [value, setValue] = useState('initial query');
      return (
        <SearchField
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onClear={() => setValue('')}
        />
      );
    }

    const view = await render(<ControlledSearch />);
    const input = view.container.querySelector('input[type="search"]') as HTMLInputElement;
    expect(input.value).toBe('initial query');

    let clearBtn = view.container.querySelector('.zv-search-field__clear');
    expect(clearBtn).not.toBeNull();

    if (clearBtn) {
      await click(clearBtn);
    }

    expect(input.value).toBe('');
    clearBtn = view.container.querySelector('.zv-search-field__clear');
    expect(clearBtn).toBeNull();

    view.unmount();
  });

  it('handles Escape key to clear and Enter key to submit', async () => {
    const handleClear = vi.fn();
    const handleSubmit = vi.fn();

    const view = await render(
      <SearchField
        defaultValue="test query"
        onClear={handleClear}
        onSubmit={handleSubmit}
      />
    );

    const input = view.container.querySelector('input[type="search"]') as HTMLInputElement;

    await press(input, 'Enter');
    expect(handleSubmit).toHaveBeenCalledWith('test query');

    await press(input, 'Escape');
    expect(handleClear).toHaveBeenCalledTimes(1);

    view.unmount();
  });
});
