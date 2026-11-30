import { Test, TestingModule } from '@nestjs/testing';
import { WeatherController } from './weather.controller';
import { WeatherService } from './weather.service';

describe('WeatherController', () => {
  let controller: WeatherController;
  let service: { getPlayerWeatherSplits: jest.Mock };

  beforeEach(async () => {
    service = { getPlayerWeatherSplits: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [WeatherController],
      providers: [{ provide: WeatherService, useValue: service }],
    }).compile();

    controller = module.get(WeatherController);
  });

  it('getPlayerWeatherSplits delegates with the query', async () => {
    const query = { playerId: 'p1' };
    const splits = { playerId: 'p1', splits: [] };
    service.getPlayerWeatherSplits.mockResolvedValue(splits);

    await expect(controller.getPlayerWeatherSplits(query)).resolves.toBe(
      splits,
    );
    expect(service.getPlayerWeatherSplits).toHaveBeenCalledWith(query);
  });
});
