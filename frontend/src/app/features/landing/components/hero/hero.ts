import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

import { HouseArt, RoomRowArt } from '../../../../shared/components/house-art/house-art';

@Component({
  selector: 'app-hero',
  standalone: true,
  imports: [RouterLink, HouseArt, RoomRowArt],
  templateUrl: './hero.html',
  styleUrl: '../../landing.css',
})
export class Hero {}
