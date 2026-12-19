import { Component, DestroyRef, inject } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter, startWith } from 'rxjs';

import { AdminBadges } from '../admin-badges';

@Component({
  selector: 'app-admin-navbar',
  standalone: true,
  imports: [RouterLink, RouterLinkActive],
  templateUrl: './navbar.html',
  host: {
    class: 'block flex-1',
  },
})
export class AdminNavbar {
  private badges = inject(AdminBadges);
  openRequests = this.badges.openRequests;

  constructor() {
    // At once (the shell is rendered after the first NavigationEnd, or only once a
    // temporary password is replaced) and after each navigation.
    inject(Router)
      .events.pipe(
        filter((e) => e instanceof NavigationEnd),
        startWith(null),
        takeUntilDestroyed(inject(DestroyRef)),
      )
      .subscribe(() => this.badges.refresh());
  }
}
