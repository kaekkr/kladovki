import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Logo } from '../../../../shared/components/logo/logo';

@Component({
  selector: 'app-footer',
  standalone: true,
  imports: [RouterLink, Logo],
  templateUrl: './footer.html',
  styleUrl: '../../landing.css',
})
export class Footer {
  readonly links = [
    { link: '/login', label: 'Войти' },
    { link: '/terms/resident_terms', label: 'Пользовательское соглашение' },
    { link: '/terms/osi_rules', label: 'Регламент для ОСИ' },
  ] as const;
}
