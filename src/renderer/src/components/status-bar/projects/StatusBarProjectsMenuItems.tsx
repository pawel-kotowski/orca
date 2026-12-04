// Local (glass build): the project buttons' rows in the status bar's right-click menu: show or hide the
// segment, and while it shows, how pinned projects look (the same choice as the list's footer).
import React from 'react'
import { GitGraph } from 'lucide-react'
import {
  DropdownMenuCheckboxItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator
} from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'
import { useStatusBarProjects } from './use-status-bar-projects-local'

/** The choice is seen at once in the bar behind the menu, so the menu stays open to compare. */
function keepMenuOpen(event: Event): void {
  event.preventDefault()
}

export function StatusBarProjectsMenuItems(): React.JSX.Element {
  const t = useTranslate()
  const projects = useStatusBarProjects()
  return (
    <>
      <DropdownMenuSeparator />
      <DropdownMenuCheckboxItem
        checked={projects.shown}
        data-status-bar-projects-toggle=""
        onCheckedChange={(checked) => projects.setShown(checked === true)}
      >
        <GitGraph className="size-3.5" />
        {t('local.statusBarProjects.title', 'Project Git Graphs')}
      </DropdownMenuCheckboxItem>
      {projects.shown ? (
        <DropdownMenuRadioGroup
          value={projects.display}
          onValueChange={(value) => projects.setDisplay(value === 'color' ? 'color' : 'name')}
        >
          <DropdownMenuRadioItem value="name" onSelect={keepMenuOpen}>
            <span aria-hidden="true" className="size-3.5 shrink-0" />
            {t('local.statusBarProjects.displayName', 'Name and colour')}
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="color" onSelect={keepMenuOpen}>
            <span aria-hidden="true" className="size-3.5 shrink-0" />
            {t('local.statusBarProjects.displayColor', 'Colour only')}
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      ) : null}
    </>
  )
}
