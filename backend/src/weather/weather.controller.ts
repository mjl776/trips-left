import { Controller, Get, Query } from '@nestjs/common';
import { WeatherService } from './weather.service';
import {
  PlayerWeatherSplits,
  PlayerWeatherSplitsQuery,
} from './weather.models';

@Controller()
export class WeatherController {
  constructor(private readonly weatherService: WeatherService) {}

  @Get('player-weather-splits')
  getPlayerWeatherSplits(
    @Query() query: PlayerWeatherSplitsQuery,
  ): Promise<PlayerWeatherSplits> {
    return this.weatherService.getPlayerWeatherSplits(query);
  }
}
