import { useState } from 'react'
import { User, Lock, Database } from 'lucide-react'
import { ProfileSettings } from '@/components/settings/ProfileSettings'
import { PasswordSettings } from '@/components/settings/PasswordSettings'
import { DataSettings } from '@/components/settings/DataSettings'
import { PageHelp } from '@/components/shared/PageHelp'

type TabType = 'profile' | 'password' | 'data'

const TABS: { id: TabType; label: string; icon: typeof User }[] = [
  { id: 'profile', label: 'Profile', icon: User },
  { id: 'password', label: 'Password', icon: Lock },
  { id: 'data', label: 'Your data', icon: Database },
]

const HELP = [
  ['What is here?', 'Profile (your name and details), Password, and Your data (backup and import).'],
  ['How do I make a backup?', 'Under Your data, download a copy of your data. Do this before you remove an account.'],
  ['What can I import?', 'A file you exported from this app (JSON or a zip of CSVs), or a CSV of transactions with the columns account, transaction_date, transaction_type, amount and description.'],
  ['How does an import work?', 'An import only adds. It never changes or deletes what you have: accounts and people with the same name are reused, and rows you already have are skipped. You see a preview first.'],
] as const

export function SettingsPage() {
  const [activeTab, setActiveTab] = useState<TabType>('profile')

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-1">
        <h2 className="text-2xl font-bold text-navy">Settings</h2>
        <PageHelp title="settings" items={HELP} />
      </div>

      {/* Tab navigation */}
      <div className="flex gap-1 border-b border-border">
        {TABS.map((tab) => {
          const Icon = tab.icon
          const isActive = activeTab === tab.id
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={
                'flex items-center gap-1.5 px-4 py-2 text-sm font-medium border-b-2 transition-colors min-h-[24px] ' +
                (isActive
                  ? 'border-primary text-primary'
                  : 'border-transparent text-muted-foreground hover:text-foreground hover:border-muted')
              }
            >
              <Icon size={16} />
              {tab.label}
            </button>
          )
        })}
      </div>

      {/* Tab content */}
      <div role="tabpanel">
        {activeTab === 'profile' && <ProfileSettings />}
        {activeTab === 'password' && <PasswordSettings />}
        {activeTab === 'data' && <DataSettings />}
      </div>
    </div>
  )
}

