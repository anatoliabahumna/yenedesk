import { useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Activity, CalendarDays, Wallet } from 'lucide-react'
import { PageHeader } from '@/components/app/PageHeader'
import { SegmentedControl } from '@/components/app/SegmentedControl'
import Finance from '@/modules/Finance'
import Fitness from '@/modules/Fitness'
import Meals from '@/modules/Meals'

const LOG_TABS = [
  {
    id: 'money',
    label: 'Money',
    icon: Wallet,
    title: 'Money Logs',
    description: 'Income, expenses, and category trends that support your weekly review.',
  },
  {
    id: 'fitness',
    label: 'Fitness',
    icon: Activity,
    title: 'Fitness Logs',
    description: 'Workouts and movement history as supporting signals, not a separate product pillar.',
  },
  {
    id: 'meals',
    label: 'Meals',
    icon: CalendarDays,
    title: 'Meal Logs',
    description: 'Meal plans and recipe references that stay easy to review and maintain.',
  },
]

export default function Logs() {
  const [searchParams, setSearchParams] = useSearchParams()
  const currentTab = searchParams.get('tab') || 'money'
  const activeTab = LOG_TABS.find((tab) => tab.id === currentTab) || LOG_TABS[0]

  const content = useMemo(() => {
    if (activeTab.id === 'fitness') return <Fitness embedded />
    if (activeTab.id === 'meals') return <Meals embedded />
    return <Finance embedded />
  }, [activeTab.id])

  return (
    <div className="space-y-6">
      <PageHeader
        title={activeTab.title}
        description={activeTab.description}
        actions={
          <SegmentedControl
            items={LOG_TABS}
            value={activeTab.id}
            onChange={(nextTab) => setSearchParams({ tab: nextTab })}
          />
        }
      />

      {content}
    </div>
  )
}
