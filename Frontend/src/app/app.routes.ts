import { Routes } from '@angular/router';
import { Home } from './home/home';
import { About } from './about/about';
import { Catalogue } from './catalogue/catalogue';
import { AiHelper } from './ai-helper/ai-helper';

export const routes: Routes = [
  { path: '', component: Home },
  { path: 'home', component: Home },
  { path: 'about', component: About },
  { path: 'catalogue', component: Catalogue },
  { path: 'ai-helper', component: AiHelper },
  { path: '**', redirectTo: '' }
];
