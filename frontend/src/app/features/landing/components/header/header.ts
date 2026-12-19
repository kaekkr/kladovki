import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Logo } from '../../../../shared/components/logo/logo';

@Component({
  selector: 'app-header',
  standalone: true,
  imports: [RouterLink, Logo],
  templateUrl: './header.html',
  styleUrl: '../../landing.css',
})
export class Header {
  readonly links = [
    { id: 'solutions', label: 'Жителям' },
    { id: 'osi', label: 'Для ОСИ' },
    { id: 'features', label: 'Возможности' },
    { id: 'contacts', label: 'Контакты' },
  ] as const;
}
