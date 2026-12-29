// ゲームロジックの公開 API(rules.md v0.2)
export { applyMove, getOptions, isGameOver } from './engine';
export { explainSpace } from './explain';
export { isCheckpoint, replay, undoLast } from './history';
export { labelOf, sourceText } from './labels';
export { finalScores, scoreBreakdown, winners, type ScoreBreakdown } from './score';
export { createGame } from './setup';
export { effectiveSeats, shelfSlotsOf } from './town';
export { viewFor, type GameView, type PlayerView, type Progress } from './view';
export type {
  GameConfig,
  GameEvent,
  GameState,
  Option,
  OptionKind,
  Pending,
  Phase,
  PlayerState,
  Reason,
  SecretInPlay,
  Source,
  SpecialtyInPlay,
  StapleOnShelf,
  Target,
  Task,
  TownSpaceKey,
} from './types';
