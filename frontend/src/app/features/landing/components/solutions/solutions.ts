import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

/** What the service does for a resident (three steps) and for the ОСИ. */
@Component({
  selector: 'app-solutions',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './solutions.html',
  styleUrl: '../../landing.css',
})
export class Solutions {
  readonly steps = [
    { title: 'Войдите по ИИН', text: 'Если аккаунта ещё нет, создайте его: понадобятся ИИН и телефон.' },
    { title: 'Выберите кладовку', text: 'Площадь, этаж, подъезд и цена в месяц видны до брони.' },
    { title: 'Оплатите в Kaspi', text: 'Счёт придёт на ваш номер. Аренда начнётся после оплаты.' },
  ] as const;

  readonly osi = [
    'Кладовки, тариф за м² и аренды',
    'Должники с кнопкой «Позвонить»',
    'Заявки жителей на возврат и досрочное завершение',
    'Отчёты, которые открываются в Excel',
  ] as const;
}
