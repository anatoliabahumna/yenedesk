import { useMemo, useState } from 'react'
import { Repeat2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Drawer,
  DrawerBody,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from '@/components/ui/drawer'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { getLocalDateString } from '@/lib/dates'

const WEEKDAYS = [
  { value: '1', label: 'Monday' },
  { value: '2', label: 'Tuesday' },
  { value: '3', label: 'Wednesday' },
  { value: '4', label: 'Thursday' },
  { value: '5', label: 'Friday' },
  { value: '6', label: 'Saturday' },
  { value: '0', label: 'Sunday' },
]

const MONTH_DAYS = [
  ...Array.from({ length: 28 }, (_, index) => ({ value: String(index + 1), label: `${index + 1}` })),
  { value: 'last', label: 'Last day' },
]

function buildRule({ frequency, weekday, monthDay, time }) {
  if (frequency === 'weekly') return `weekly:${weekday}@${time}`
  return `monthly:${monthDay}@${time}`
}

export function RecurringDrawer({ categories, open, onOpenChange, onSubmit, isSubmitting }) {
  const defaultCategory = useMemo(
    () => categories.find((category) => category.kind === 'expense')?.id || categories[0]?.id || '',
    [categories],
  )
  const [form, setForm] = useState({
    category_id: defaultCategory,
    amount: '',
    next_due_date: getLocalDateString(),
    frequency: 'monthly',
    weekday: '1',
    monthDay: '1',
    time: '09:00',
    note: '',
  })

  const updateForm = (key, value) => setForm((current) => ({ ...current, [key]: value }))

  const submit = async (event) => {
    event.preventDefault()
    const success = await onSubmit({
      category_id: Number(form.category_id || defaultCategory),
      amount: Number(form.amount),
      next_due_date: form.next_due_date,
      recurrence_rule: buildRule(form),
      note: form.note,
    })

    if (success) {
      setForm((current) => ({
        ...current,
        category_id: defaultCategory,
        amount: '',
        next_due_date: getLocalDateString(),
        note: '',
      }))
      onOpenChange(false)
    }
  }

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent>
        <DrawerHeader>
          <DrawerTitle>New recurring transaction</DrawerTitle>
          <DrawerDescription>Choose a category, amount, next date, and repeat schedule.</DrawerDescription>
        </DrawerHeader>
        <DrawerBody>
          <form onSubmit={submit} className="space-y-4">
            <Field label="Category" htmlFor="recurring-category">
              <Select
                id="recurring-category"
                value={form.category_id || defaultCategory}
                onChange={(event) => updateForm('category_id', event.target.value)}
                required
              >
                <option value="">Category</option>
                {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
              </Select>
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Amount" htmlFor="recurring-amount">
                <Input
                  id="recurring-amount"
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={form.amount}
                  onChange={(event) => updateForm('amount', event.target.value)}
                  required
                />
              </Field>
              <Field label="Next due date" htmlFor="recurring-next-date">
                <Input
                  id="recurring-next-date"
                  type="date"
                  value={form.next_due_date}
                  onChange={(event) => updateForm('next_due_date', event.target.value)}
                  required
                />
              </Field>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Frequency" htmlFor="recurring-frequency">
                <Select
                  id="recurring-frequency"
                  value={form.frequency}
                  onChange={(event) => updateForm('frequency', event.target.value)}
                >
                  <option value="monthly">Monthly</option>
                  <option value="weekly">Weekly</option>
                </Select>
              </Field>
              <Field label="Time" htmlFor="recurring-time">
                <Input
                  id="recurring-time"
                  type="time"
                  value={form.time}
                  onChange={(event) => updateForm('time', event.target.value)}
                  required
                />
              </Field>
            </div>

            {form.frequency === 'weekly' ? (
              <Field label="Repeat on" htmlFor="recurring-weekday">
                <Select
                  id="recurring-weekday"
                  value={form.weekday}
                  onChange={(event) => updateForm('weekday', event.target.value)}
                >
                  {WEEKDAYS.map((day) => <option key={day.value} value={day.value}>{day.label}</option>)}
                </Select>
              </Field>
            ) : (
              <Field label="Day of month" htmlFor="recurring-month-day">
                <Select
                  id="recurring-month-day"
                  value={form.monthDay}
                  onChange={(event) => updateForm('monthDay', event.target.value)}
                >
                  {MONTH_DAYS.map((day) => <option key={day.value} value={day.value}>{day.label}</option>)}
                </Select>
              </Field>
            )}

            <Field label="Note" htmlFor="recurring-note">
              <Textarea
                id="recurring-note"
                value={form.note}
                onChange={(event) => updateForm('note', event.target.value)}
                placeholder="Optional note"
              />
            </Field>

            <div className="flex justify-end gap-2 border-t border-border pt-4">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSubmitting || !form.amount || !form.next_due_date}>
                <Repeat2 className="h-4 w-4" aria-hidden="true" />
                Add recurring
              </Button>
            </div>
          </form>
        </DrawerBody>
      </DrawerContent>
    </Drawer>
  )
}
