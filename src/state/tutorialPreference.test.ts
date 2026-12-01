import AsyncStorage from '@react-native-async-storage/async-storage';
import { beforeEach, expect, it } from '@jest/globals';
import { hasSeenTutorial, markTutorialSeen } from './accountStorage';

beforeEach(async () => { await AsyncStorage.clear(); });
it('lembra a conclusão separadamente para cada conta', async () => {
  expect(await hasSeenTutorial('conta-1')).toBe(false);
  await markTutorialSeen('conta-1');
  expect(await hasSeenTutorial('conta-1')).toBe(true);
  expect(await hasSeenTutorial('conta-2')).toBe(false);
});
