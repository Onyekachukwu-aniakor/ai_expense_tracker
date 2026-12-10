import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TransactionRow } from './TransactionRow';
import { Segmented } from './ui/Segmented';
import { FilterChips } from './TransactionFilters';

const base = { id: 't1', type: 'expense', amount: 4520, date: '2026-11-05T00:00:00Z', note: 'Tesco', categoryId: { name: 'Groceries' }, accountId: { name: 'Main account' } };

describe('TransactionRow', () => {
  it('shows the amount, category and date', () => {
    render(<TransactionRow tx={base} />);
    expect(screen.getByText('Tesco')).toBeInTheDocument();
    expect(screen.getByText('−£45.20')).toBeInTheDocument();
    expect(screen.getByText('Groceries')).toBeInTheDocument();
    expect(screen.getByText(/05\/11\/2026 · Main account/)).toBeInTheDocument();
  });

  it('shows the approval status and the submitter for company expenses', () => {
    render(<TransactionRow tx={{ ...base, status: 'pending_finance', createdBy: { firstName: 'Tom', lastName: 'Ellis' } }} showPerson />);
    expect(screen.getByText('With Finance')).toBeInTheDocument();
    expect(screen.getByText(/Tom Ellis/)).toBeInTheDocument();
  });

  it('marks reversals and receipts', () => {
    render(<TransactionRow tx={{ ...base, amount: -1000, reversalOf: { note: 'x' }, receipt: { uploadId: 'u1' } }} />);
    expect(screen.getByText('Reversal')).toBeInTheDocument();
    expect(screen.getByText('+£10.00')).toBeInTheDocument();
    expect(screen.getByLabelText('Has a receipt')).toBeInTheDocument();
  });

  it('is a button when clickable', async () => {
    const onClick = vi.fn();
    render(<TransactionRow tx={base} onClick={onClick} />);
    await userEvent.click(screen.getByRole('button', { name: /Tesco/ }));
    expect(onClick).toHaveBeenCalledOnce();
  });
});

describe('Segmented', () => {
  it('works as a radio group', async () => {
    const onChange = vi.fn();
    render(<Segmented label="Period" value="month" onChange={onChange} options={[{ value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }]} />);
    expect(screen.getByRole('radio', { name: 'Month' })).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(screen.getByRole('radio', { name: 'Week' }));
    expect(onChange).toHaveBeenCalledWith('week');
  });
});

describe('FilterChips', () => {
  it('lists active filters and removes one', async () => {
    const onRemove = vi.fn();
    render(<FilterChips params={new URLSearchParams('tag=food&min=5')} lookups={{}} onRemove={onRemove} />);
    await userEvent.click(screen.getByRole('button', { name: 'Remove filter: Tag: food' }));
    expect(onRemove).toHaveBeenCalledWith(['tag']);
    expect(screen.getByRole('button', { name: /At least £5.00/ })).toBeInTheDocument();
  });
  it('renders nothing without filters', () => {
    const { container } = render(<FilterChips params={new URLSearchParams()} lookups={{}} onRemove={() => {}} />);
    expect(container).toBeEmptyDOMElement();
  });
});
