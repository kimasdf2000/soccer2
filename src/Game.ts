import * as THREE from 'three';
import {
  CameraMode,
  CardType,
  ControllerSlot,
  CoopPlayMode,
  DifficultyLevel,
  FormationPreset,
  FoulDecision,
  GameMode,
  MatchSettings,
  MatchState,
  PassType,
  PendingRefIncident,
  RefereeCallLogItem,
  TacticalStance,
  TeamConfig,
  UserPlayRole,
  VarCameraAngle,
  WeatherCondition
} from './types';
import { AudioSystem } from './systems/AudioSystem';
import { CareerSystem } from './systems/CareerSystem';
import { PlayerInputState, TouchController } from './systems/TouchController';
import { CoopNetwork, CoopStateSnapshot } from './systems/CoopNetwork';
import { CommentarySystem } from './systems/CommentarySystem';
import { ReplaySystem } from './systems/ReplaySystem';
import { WorldCupBall, WORLD_CUP_BALLS } from './entities/WorldCupBall';
import { Stadium } from './entities/Stadium';
import { GoalCelebrationType, Player, TEAMS } from './entities/Player';
import { Referee } from './entities/Referee';
import { Linesman } from './entities/Linesman';

export interface DifficultyProfile {
  id: DifficultyLevel;
  labelKo: string;
  shortKo: string;
  descKo: string;
  aiSpeedMult: number;
  aiShootSpeedMult: number;
  aiShootFreqMult: number;
  aiPassFreqMult: number;
  aiTackleFreqMult: number;
  aiStealMult: number;
  aiGkSpeedMult: number;
  aiGkDiveAccuracy: number;
}

export const DIFFICULTY_PROFILES: Record<DifficultyLevel, DifficultyProfile> = {
  EASY: {
    id: 'EASY',
    labelKo: '🌱 쉬움 (루키)',
    shortKo: '🌱쉬움',
    descKo: '상대 AI 속도와 압박이 완만하여 누구나 쉽게 드리블과 득점을 즐길 수 있습니다.',
    aiSpeedMult: 0.76,
    aiShootSpeedMult: 0.8,
    aiShootFreqMult: 0.45,
    aiPassFreqMult: 0.6,
    aiTackleFreqMult: 0.3,
    aiStealMult: 0.42,
    aiGkSpeedMult: 0.68,
    aiGkDiveAccuracy: 0.15
  },
  NORMAL: {
    id: 'NORMAL',
    labelKo: '⚽ 보통 (프로)',
    shortKo: '⚽보통',
    descKo: '균형 잡힌 AI 속도와 수비로 표준적인 월드컵 매치를 즐깁니다.',
    aiSpeedMult: 0.96,
    aiShootSpeedMult: 0.96,
    aiShootFreqMult: 0.95,
    aiPassFreqMult: 1.0,
    aiTackleFreqMult: 0.85,
    aiStealMult: 0.82,
    aiGkSpeedMult: 0.95,
    aiGkDiveAccuracy: 0.38
  },
  HARD: {
    id: 'HARD',
    labelKo: '🔥 어려움 (월드클래스)',
    shortKo: '🔥어려움',
    descKo: '빠른 압박과 날카로운 패스·슈팅을 구사하는 월드클래스 AI입니다.',
    aiSpeedMult: 1.09,
    aiShootSpeedMult: 1.08,
    aiShootFreqMult: 1.45,
    aiPassFreqMult: 1.45,
    aiTackleFreqMult: 1.25,
    aiStealMult: 1.18,
    aiGkSpeedMult: 1.18,
    aiGkDiveAccuracy: 0.62
  },
  LEGEND: {
    id: 'LEGEND',
    labelKo: '👑 레전드 (전설)',
    shortKo: '👑레전드',
    descKo: '초고속 압박, 칼같은 구석 슈팅, 동물적인 골키퍼 반응의 최고 난이도!',
    aiSpeedMult: 1.2,
    aiShootSpeedMult: 1.18,
    aiShootFreqMult: 1.95,
    aiPassFreqMult: 1.9,
    aiTackleFreqMult: 1.55,
    aiStealMult: 1.48,
    aiGkSpeedMult: 1.38,
    aiGkDiveAccuracy: 0.82
  }
};

export class Game {
  private container: HTMLElement;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private sunLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;

  public audio: AudioSystem;
  public career: CareerSystem;
  public controls: TouchController;
  public net: CoopNetwork;
  public commentary: CommentarySystem;
  public replay: ReplaySystem;

  public stadium: Stadium;
  public ball: WorldCupBall;
  public referee: Referee;
  public northLinesman: Linesman;
  public southLinesman: Linesman;

  public players: Player[] = [];
  public homePlayers: Player[] = [];
  public awayPlayers: Player[] = [];
  public controlledPlayer: Player | null = null;
  public controlledPlayer2: Player | null = null;

  public homeTeam: TeamConfig = TEAMS.KOR;
  public awayTeam: TeamConfig = TEAMS.BRA;
  public teamSize: 5 | 7 | 11 = 7;
  public gameMode: GameMode = 'EXHIBITION';
  public difficulty: DifficultyLevel = 'NORMAL';
  public coopMode: CoopPlayMode = 'SOLO';
  public userRole: UserPlayRole = 'PLAYER';
  public weather: WeatherCondition = 'NIGHT_CLEAR';
  public formation: FormationPreset = 'BALANCED_433';
  public acePlayerLock: boolean = false;
  public handballRule: boolean = true;
  public tacticalStance: TacticalStance = 'BALANCED';
  public isPaused: boolean = false;
  private netSnapTimer: number = 0;

  // Goalkeeper Role & Save Challenge State
  public gkFastForward: boolean = false;
  public gkSavesCount: number = 0;
  public gkSaveStreak: number = 0;
  public gkHoldBallTimer: number = 0;
  public gkChallengeStage: number = 1;
  public gkChallengeScore: number = 0;
  private gkChallengePrepTimer: number = 0;
  private gkChallengeFlightTimer: number = 0;
  private gkChallengeCrossStagePending: boolean = false;
  private gkShotTargetMesh!: THREE.Mesh;

  // Referee Role, Stoppage Time, VAR Multi-Angle & Call Log State
  public refRating: number = 8.0;
  public refCorrectCalls: number = 0;
  public refWrongCalls: number = 0;
  public refCallHistory: RefereeCallLogItem[] = [];
  public varCameraAngle: VarCameraAngle = 'SIDE';
  public refStoppageActive: boolean = false;
  public refStoppageAddedMin: number = 2;
  private refStoppageRealTimer: number = 0;
  private refDistSum: number = 0;
  private refDistSamples: number = 0;
  private handballCooldown: number = 0;
  public pendingRefIncident: PendingRefIncident | null = null;
  private refIncidentSeq: number = 0;
  private refSimulationCooldown: number = 14.0;
  private refSprayApplied: boolean = false;
  private refSetPieceWhistleGranted: boolean = false;
  private refSetPieceWaitElapsed: number = 0;
  private refPositionScoreAccum: number = 0;
  private refBallBumpCooldown: number = 0;
  private refIncidentBeacon!: THREE.Mesh;
  private refVarSnapshot: {
    ballPos: THREE.Vector3;
    ballVel: THREE.Vector3;
    ownerId: string | null;
    players: { id: string; pos: THREE.Vector3; facing: number }[];
  } | null = null;

  public get isCoopActive(): boolean {
    return (
      this.coopMode === 'LOCAL_COOP' ||
      (this.coopMode === 'ONLINE_COOP' && this.net.isConnected)
    );
  }

  public get isVersus2P(): boolean {
    return (
      this.coopMode === 'LOCAL_VS' ||
      (this.coopMode === 'ONLINE_VS' && this.net.isConnected)
    );
  }

  public get isAsymGkCoop(): boolean {
    return this.coopMode === 'LOCAL_GK_COOP';
  }

  public get hasActiveSecondHuman(): boolean {
    return this.isCoopActive || this.isVersus2P || this.isAsymGkCoop;
  }

  public matchState: MatchState = 'KICKOFF';
  public cameraMode: CameraMode = 'BROADCAST';

  public homeScore: number = 0;
  public awayScore: number = 0;
  public homeYellows: number = 0;
  public awayYellows: number = 0;
  public homeReds: number = 0;
  public awayReds: number = 0;

  public half: 1 | 2 = 1;
  public matchClockSec: number = 0;
  public halfDurationSec: number = 180;

  // Tournament State (8강 -> 4강 -> 결승 -> 우승!)
  public tournamentRound: 1 | 2 | 3 = 1; // 1=8강(QF), 2=4강(SF), 3=결승(FINAL)
  private tournamentOpponents: string[] = ['BRA', 'FRA', 'ARG'];

  // Penalty Shootout Mode State
  public shootoutRound: number = 1;
  public shootoutIsUserTurn: boolean = true;
  public shootoutHomeResults: ('O' | 'X')[] = [];
  public shootoutAwayResults: ('O' | 'X')[] = [];

  // Free Kick Challenge Mode State
  public fkChallengeStage: number = 1;
  public fkChallengeScore: number = 0;
  public fkChallengeBest: number = 0;

  // Set-piece & Foul state
  public activeFoul: FoulDecision | null = null;
  private stateTimer: number = 0;
  private cardSoundPlayed: boolean = false;
  private secondCardSoundPlayed: boolean = false;

  private setPieceKicker: Player | null = null;
  private setPieceTeam: 'HOME' | 'AWAY' = 'HOME';
  private setPieceAimYaw: number = 0;
  private setPieceAimY: number = 1.8;
  private setPieceAimZ: number = 0;
  private aiSetPieceTimer: number = 0;
  private userPenaltyDiveChoice: number = 0;

  // Offside tracking on pass
  private pendingOffsideReceiverId: string | null = null;
  private pendingOffsideLineX: number = 0;

  // Aerial Header Shot Early-Input Buffer (P1 & P2)
  private p1BufferedShootPower: number | null = null;
  private p1BufferedShootTimer: number = 0;
  private p2BufferedShootPower: number | null = null;
  private p2BufferedShootTimer: number = 0;
  private turfSprayAccum: number = 0;

  // Bench substitution index & celebration tracking
  private benchIndex: number = 0;
  private celebratingScorer: Player | null = null;
  private celebrationCounter: number = 0;

  // Camera smoothing vectors
  private camPosTarget: THREE.Vector3 = new THREE.Vector3(0, 26, 38);
  private camLookTarget: THREE.Vector3 = new THREE.Vector3(0, 1, 0);
  private currentCamLook: THREE.Vector3 = new THREE.Vector3(0, 1, 0);

  // Minimap Canvas
  private radarCanvas: HTMLCanvasElement;
  private radarCtx: CanvasRenderingContext2D;

  private lastFrameTime: number = performance.now();

  constructor(container: HTMLElement) {
    this.container = container;
    this.audio = new AudioSystem();
    this.career = new CareerSystem();
    this.controls = new TouchController();
    this.net = new CoopNetwork();
    this.commentary = new CommentarySystem();
    this.replay = new ReplaySystem();

    this.setupNetworkCallbacks();

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x071124);
    this.scene.fog = new THREE.FogExp2(0x08152b, 0.0026);

    this.camera = new THREE.PerspectiveCamera(
      46,
      window.innerWidth / window.innerHeight,
      0.5,
      300
    );
    this.camera.position.set(0, 26, 38);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.container.appendChild(this.renderer.domElement);

    this.setupLighting();

    this.stadium = new Stadium(this.scene);
    this.ball = new WorldCupBall(this.scene, 'trionda_26');
    this.referee = new Referee(this.scene);
    this.northLinesman = new Linesman(this.scene, 'NORTH');
    this.southLinesman = new Linesman(this.scene, 'SOUTH');

    // 3D Goalkeeper Shot Arrival Target Ring (on HOME goal line X = -HALF_LENGTH)
    const gkRingGeo = new THREE.RingGeometry(0.45, 0.72, 32);
    gkRingGeo.rotateY(Math.PI / 2);
    this.gkShotTargetMesh = new THREE.Mesh(
      gkRingGeo,
      new THREE.MeshBasicMaterial({
        color: 0x00e5ff,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
        depthWrite: false
      })
    );
    this.gkShotTargetMesh.visible = false;
    this.scene.add(this.gkShotTargetMesh);

    // 3D Referee Pending Incident Beacon Ring on pitch
    const refBeaconGeo = new THREE.RingGeometry(1.1, 1.48, 32);
    refBeaconGeo.rotateX(-Math.PI / 2);
    this.refIncidentBeacon = new THREE.Mesh(
      refBeaconGeo,
      new THREE.MeshBasicMaterial({
        color: 0xd4ff00,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
        depthWrite: false
      })
    );
    this.refIncidentBeacon.position.y = 0.06;
    this.refIncidentBeacon.visible = false;
    this.scene.add(this.refIncidentBeacon);

    this.radarCanvas = document.getElementById('radar-canvas') as HTMLCanvasElement;
    this.radarCtx = this.radarCanvas.getContext('2d')!;

    window.addEventListener('resize', () => this.onResize());

    this.startNewMatch({
      homeTeamId: 'KOR',
      awayTeamId: 'BRA',
      teamSize: 7,
      ballId: 'trionda_26',
      halfDurationSec: 180,
      gameMode: 'EXHIBITION'
    });

    this.animate();
  }

  private setupLighting(): void {
    this.hemiLight = new THREE.HemisphereLight(0xe0f2fe, 0x15803d, 0.88);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfffbeb, 1.75);
    this.sunLight.position.set(36, 62, 34);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    this.sunLight.shadow.bias = -0.00035;
    this.sunLight.shadow.normalBias = 0.02;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 165;
    const d = 62;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.scene.add(this.sunLight);

    // Cool stadium floodlight rim/fill light from opposite corner for crisp 3D depth
    const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.62);
    rimLight.position.set(-42, 44, -36);
    this.scene.add(rimLight);
  }

  public setWeather(weather: WeatherCondition, showNotice: boolean = true): void {
    this.weather = weather;
    this.stadium.setWeatherCondition(weather, this.scene, this.sunLight, this.hemiLight);
    this.ball.weatherCondition = weather;

    if (this.gameMode !== 'FREE_KICK_CHALLENGE' && this.gameMode !== 'GK_SAVE_CHALLENGE') {
      if (weather === 'WINDY') {
        this.ball.windForce.set(1.4, 0, 3.8);
      } else if (weather === 'RAIN') {
        this.ball.windForce.set(0, 0, -1.2);
      } else {
        this.ball.windForce.set(0, 0, 0);
      }
    }

    if (showNotice) {
      const labels: Record<WeatherCondition, [string, string]> = {
        NIGHT_CLEAR: ['🌙 야간 조명 스타디움', '표준 잔디 마찰과 쾌청한 월드컵 야간 경기 환경입니다.'],
        DAY_SUNNY: ['☀️ 주간 쾌청 스타디움', '화창한 오후 햇살 아래 선명한 시야로 경기를 펼칩니다!'],
        RAIN: ['🌧️ 수중전 (빗속 경기!)', '젖은 잔디에서 땅볼 패스·슈팅이 빠르게 미끄러지고 태클·펀칭 변수가 증가합니다!'],
        SNOW: ['❄️ 설원 매치 (눈 내리는 구장!)', '눈 쌓인 잔디 마찰로 공의 구름이 묵직해집니다!'],
        WINDY: ['💨 강풍 주의보 매치!', '강한 측풍(3.8m/s)을 타고 로빙 패스와 중거리 슈팅 궤적이 크게 휘어집니다!']
      };
      const [title, desc] = labels[weather];
      this.showBanner(title, desc, 'banner-setpiece', 2.2);
    }
  }

  private setupNetworkCallbacks(): void {
    this.net.onGuestConnected = () => {
      if (this.coopMode !== 'ONLINE_VS') {
        this.coopMode = 'ONLINE_COOP';
      }
      this.controls.isLocalCoop = false;
      this.controls.isOnlineCoopHost = true;
      this.syncCoopControllers();
      this.updateCoopHUDLayout();
      this.updateModeSpecificHUD();
      this.sendNetworkInitPayload();
      const isVs = this.coopMode === 'ONLINE_VS';
      this.showBanner(
        isVs ? '⚔️ 온라인 1P vs 2P 대전 연결 완료!' : '🤝 온라인 2인 협동 연결 완료! (1P + 2P 같은 팀)',
        isVs
          ? `1P(${this.homeTeam.shortName} 시안) vs 2P(${this.awayTeam.shortName} 핑크) 실시간 라이벌 매치 시작!`
          : `${this.homeTeam.flag} ${this.homeTeam.name} 팀에서 [1P 시안]과 [2P 그린]으로 함께 플레이합니다!`,
        'banner-clean',
        2.8
      );
    };

    this.net.onGuestInput = (inp) => {
      this.controls.applyRemoteGuestInput(inp);
    };

    this.net.onGuestReceiveInit = (payload) => {
      const netMode: CoopPlayMode = payload.coopMode === 'ONLINE_VS' ? 'ONLINE_VS' : 'ONLINE_COOP';
      this.coopMode = netMode;
      this.controls.isLocalCoop = false;
      this.controls.isOnlineCoopHost = false;
      this.startNewMatch({
        homeTeamId: payload.homeTeamId,
        awayTeamId: payload.awayTeamId,
        teamSize: payload.teamSize,
        ballId: payload.ballId,
        halfDurationSec: payload.halfDurationSec,
        gameMode: payload.gameMode,
        difficulty: payload.difficulty,
        coopMode: netMode,
        weather: payload.weather,
        formation: payload.formation
      });
      this.updateCoopHUDLayout();
      document.getElementById('lobby-modal')?.classList.add('hidden');
      const isVs = netMode === 'ONLINE_VS';
      this.showBanner(
        isVs ? `⚔️ 온라인 1:1 대전 합류! (${this.awayTeam.name})` : '🌐 2P 파트너 합류 완료! (같은 HOME 팀)',
        isVs
          ? '당신은 상대 팀(AWAY 2P 핑크)을 조작해 왼쪽 골문을 공략합니다!'
          : '당신은 [2P 네온 그린] 마커 선수를 조작합니다! 1P와 패스를 주고받으며 득점하세요!',
        'banner-clean',
        3.0
      );
    };

    this.net.onGuestReceiveSnap = (snap) => {
      this.applyNetworkSnapshot(snap);
    };

    this.net.onGuestReceiveBanner = (title, sub, cls, dur) => {
      this.showBanner(title, sub, cls, dur, true);
    };

    this.net.onDisconnected = () => {
      this.controls.isOnlineCoopHost = false;
      this.controls.resetP2State();
      if (this.coopMode === 'ONLINE_COOP' || this.coopMode === 'ONLINE_VS') {
        this.coopMode = 'SOLO';
      }
      this.syncCoopControllers();
      this.updateCoopHUDLayout();
      this.updateModeSpecificHUD();
    };
  }

  public sendNetworkInitPayload(): void {
    if (this.net.role === 'HOST' && this.net.isConnected) {
      this.net.send({
        t: 'init',
        payload: {
          homeTeamId: this.homeTeam.id,
          awayTeamId: this.awayTeam.id,
          teamSize: this.teamSize,
          ballId: this.ball.currentBallId,
          halfDurationSec: this.halfDurationSec,
          gameMode: this.gameMode,
          difficulty: this.difficulty,
          coopMode: this.coopMode,
          weather: this.weather,
          formation: this.formation
        }
      });
    }
  }

  public setCoopMode(mode: CoopPlayMode, showNotice: boolean = true): void {
    if (mode !== 'ONLINE_COOP' && mode !== 'ONLINE_VS' && this.net.role !== 'NONE') {
      this.net.disconnect();
    }
    this.coopMode = mode;
    if (mode !== 'SOLO' && this.userRole !== 'PLAYER') {
      this.userRole = 'PLAYER';
      this.controls.userRole = 'PLAYER';
      this.referee.isUserControlled = false;
      if (this.cameraMode === 'GK_BEHIND' || this.cameraMode === 'REF_FOLLOW') {
        this.cameraMode = 'BROADCAST';
      }
    }
    const isLocalDual =
      mode === 'LOCAL_COOP' || mode === 'LOCAL_VS' || mode === 'LOCAL_GK_COOP';
    this.controls.isLocalCoop = isLocalDual;
    this.controls.isOnlineCoopHost =
      (mode === 'ONLINE_COOP' || mode === 'ONLINE_VS') && this.net.role === 'HOST';
    this.controls.resetP2State();
    this.syncCoopControllers();
    this.updateRoleHUD();
    this.updateCoopHUDLayout();
    this.updateModeSpecificHUD();

    if (showNotice) {
      if (mode === 'LOCAL_COOP') {
        const p1Name = this.controlledPlayer?.starName || '1P';
        const p2Name = this.controlledPlayer2?.starName || '2P';
        this.showBanner(
          `👥 2인 협동 모드 ON! (같은 ${this.homeTeam.shortName} 팀)`,
          `[1P 시안: ${p1Name}] + [2P 그린: ${p2Name}] • WASD vs 방향키 / 듀얼 터치패드!`,
          'banner-clean',
          2.6
        );
      } else if (mode === 'LOCAL_VS') {
        this.showBanner(
          `⚔️ 로컬 1P vs 2P 라이벌 대전 ON!`,
          `1P(${this.homeTeam.shortName} 시안: WASD) vs 2P(${this.awayTeam.shortName} 핑크: 방향키+Enter/Num1·2·3)!`,
          'banner-yellow',
          2.8
        );
      } else if (mode === 'LOCAL_GK_COOP') {
        this.showBanner(
          `🧤 비대칭 협동 ON! (1P 필드 선수 + 2P 골키퍼)`,
          `1P(WASD)가 공격을 이끌고, 2P(방향키+Enter 다이빙/Num2 캐치)가 골문을 지킵니다!`,
          'banner-clean',
          2.8
        );
      } else if (mode === 'SOLO') {
        this.showBanner(
          '👤 1인 플레이 모드 전환',
          '단독 조작 모드로 전환되었습니다.',
          'banner-setpiece',
          1.6
        );
      }
    }
  }

  public toggleLocalCoop(): CoopPlayMode {
    const order: CoopPlayMode[] = ['SOLO', 'LOCAL_COOP', 'LOCAL_VS', 'LOCAL_GK_COOP'];
    const idx = order.indexOf(this.coopMode);
    const next: CoopPlayMode = idx >= 0 ? order[(idx + 1) % order.length] : 'LOCAL_COOP';
    this.setCoopMode(next, true);
    return this.coopMode;
  }

  public updateCoopHUDLayout(): void {
    const bottomHud = document.getElementById('bottom-hud');
    const p2Deck = document.getElementById('p2-coop-deck');
    const p1Tag = document.getElementById('p1-joy-tag');
    const p2Tag = document.querySelector('#p2-joystick-zone .joy-hint');
    const coopQuickBtn = document.getElementById('btn-quick-coop');
    const coopPill = document.getElementById('hud-coop-status');

    const isLocal2P =
      this.coopMode === 'LOCAL_COOP' ||
      this.coopMode === 'LOCAL_VS' ||
      this.coopMode === 'LOCAL_GK_COOP';
    const isOnline2P =
      (this.coopMode === 'ONLINE_COOP' || this.coopMode === 'ONLINE_VS') && this.net.isConnected;

    bottomHud?.classList.toggle('local-coop-active', isLocal2P);
    p2Deck?.classList.toggle('hidden', !isLocal2P);

    if (p2Tag) {
      if (this.coopMode === 'LOCAL_VS') {
        p2Tag.textContent = `2P ${this.awayTeam.shortName} 핑크 (방향키·우측터치)`;
        p2Tag.className = 'joy-hint tag-vs-away';
      } else if (this.coopMode === 'LOCAL_GK_COOP') {
        p2Tag.textContent = '2P 골키퍼 (방향키·우측터치)';
        p2Tag.className = 'joy-hint tag-p2';
      } else {
        p2Tag.textContent = '2P 그린 (방향키·우측터치)';
        p2Tag.className = 'joy-hint tag-p2';
      }
    }

    if (p1Tag) {
      if (isOnline2P && this.net.role === 'GUEST') {
        p1Tag.textContent =
          this.coopMode === 'ONLINE_VS'
            ? `2P ${this.awayTeam.shortName} 대전 (WASD·터치)`
            : '2P 그린 조작 (WASD·터치)';
        p1Tag.className = this.coopMode === 'ONLINE_VS' ? 'joy-hint tag-vs-away' : 'joy-hint tag-p2';
      } else if (isLocal2P || isOnline2P) {
        p1Tag.textContent = isLocal2P ? `1P ${this.homeTeam.shortName} 시안 (WASD)` : '1P 시안 조작 (호스트)';
        p1Tag.className = 'joy-hint tag-p1';
      } else if (this.userRole === 'GOALKEEPER') {
        p1Tag.textContent = '골키퍼 이동/다이빙 방향 (WASD·터치)';
        p1Tag.className = 'joy-hint';
      } else if (this.userRole === 'REFEREE') {
        p1Tag.textContent = '주심 이동/위치 선정 (WASD·터치)';
        p1Tag.className = 'joy-hint';
      } else {
        p1Tag.textContent = this.acePlayerLock
          ? '🌟 에이스 고정 조작 (WASD·콜플레이)'
          : '이동 / 조준 (WASD·터치)';
        p1Tag.className = 'joy-hint';
      }
    }

    if (coopQuickBtn) {
      if (isOnline2P) {
        coopQuickBtn.textContent =
          this.coopMode === 'ONLINE_VS'
            ? `⚔️ 온라인대전(${this.net.roomCode})`
            : `🌐 2인온라인(${this.net.roomCode})`;
        coopQuickBtn.classList.add('coop-active');
      } else if (this.coopMode === 'LOCAL_VS') {
        coopQuickBtn.textContent = '⚔️ 1:1대전 ON';
        coopQuickBtn.classList.add('coop-active');
      } else if (this.coopMode === 'LOCAL_GK_COOP') {
        coopQuickBtn.textContent = '🧤 1P+2P키퍼';
        coopQuickBtn.classList.add('coop-active');
      } else if (this.coopMode === 'LOCAL_COOP') {
        coopQuickBtn.textContent = '👥 2인협동 ON';
        coopQuickBtn.classList.add('coop-active');
      } else {
        coopQuickBtn.textContent = '👥 멀티전환';
        coopQuickBtn.classList.remove('coop-active');
      }
    }

    if (coopPill) {
      if (isOnline2P) {
        coopPill.textContent =
          this.coopMode === 'ONLINE_VS'
            ? `⚔️ 온라인 1:1 대전 (방:${this.net.roomCode})`
            : `🌐 같은팀 2P (방:${this.net.roomCode})`;
        coopPill.classList.add('coop-pill-on');
      } else if (this.coopMode === 'LOCAL_VS') {
        coopPill.textContent = `⚔️ 로컬 1:1 (${this.homeTeam.shortName} vs ${this.awayTeam.shortName})`;
        coopPill.classList.add('coop-pill-on');
      } else if (this.coopMode === 'LOCAL_GK_COOP') {
        coopPill.textContent = `🧤 1P 필드 + 2P 골키퍼`;
        coopPill.classList.add('coop-pill-on');
      } else if (this.coopMode === 'LOCAL_COOP') {
        coopPill.textContent = `👥 같은팀 2인 협동`;
        coopPill.classList.add('coop-pill-on');
      } else {
        coopPill.textContent = `👤 1인 (터치시 멀티 전환)`;
        coopPill.classList.remove('coop-pill-on');
      }
    }
  }

  public startNewMatch(settings: MatchSettings): void {
    this.setPaused(false);
    this.homeTeam = TEAMS[settings.homeTeamId] || TEAMS.KOR;
    this.gameMode = settings.gameMode || 'EXHIBITION';
    if (settings.difficulty) {
      this.difficulty = settings.difficulty;
    }
    if (settings.coopMode) {
      this.coopMode = settings.coopMode;
      this.controls.isLocalCoop =
        this.coopMode === 'LOCAL_COOP' ||
        this.coopMode === 'LOCAL_VS' ||
        this.coopMode === 'LOCAL_GK_COOP';
      this.controls.isOnlineCoopHost =
        (this.coopMode === 'ONLINE_COOP' || this.coopMode === 'ONLINE_VS') &&
        this.net.role === 'HOST';
    }
    if (settings.playRole) {
      this.userRole = settings.playRole;
    }
    if (this.gameMode === 'GK_SAVE_CHALLENGE') {
      this.userRole = 'GOALKEEPER';
    }
    if (settings.weather) {
      this.weather = settings.weather;
    }
    if (settings.formation) {
      this.formation = settings.formation;
    }
    if (settings.acePlayerLock !== undefined) {
      this.acePlayerLock = settings.acePlayerLock;
    }
    if (settings.handballRule !== undefined) {
      this.handballRule = settings.handballRule;
    }
    this.teamSize = settings.teamSize;
    this.halfDurationSec = settings.halfDurationSec;
    this.benchIndex = 0;

    // Reset role stats & referee state
    this.gkSavesCount = 0;
    this.gkSaveStreak = 0;
    this.gkHoldBallTimer = 0;
    this.refRating = 8.0;
    this.refCorrectCalls = 0;
    this.refWrongCalls = 0;
    this.refCallHistory = [];
    this.refDistSum = 0;
    this.refDistSamples = 0;
    this.refStoppageActive = false;
    this.refStoppageRealTimer = 0;
    this.pendingRefIncident = null;
    this.refVarSnapshot = null;
    this.refSimulationCooldown = 14.0;
    this.hideRefDecisionPanel();
    document.getElementById('ref-report-modal')?.classList.add('hidden');
    this.gkShotTargetMesh.visible = false;
    this.refIncidentBeacon.visible = false;
    this.referee.isUserControlled = this.userRole === 'REFEREE';
    this.controls.userRole = this.userRole;
    this.career.renderLobbyBadgeBar();

    if (this.gameMode === 'TOURNAMENT') {
      this.tournamentRound = 1;
      const pool = Object.keys(TEAMS).filter((id) => id !== this.homeTeam.id);
      this.tournamentOpponents = pool.slice(0, 3);
      this.awayTeam = TEAMS[this.tournamentOpponents[0]] || TEAMS.BRA;
    } else {
      this.awayTeam = TEAMS[settings.awayTeamId] || TEAMS.BRA;
    }

    this.ball.setBallStyle(settings.ballId);
    this.ball.windForce.set(0, 0, 0);
    this.setWeather(this.weather, false);
    this.stadium.challengeRingsGroup.visible = this.gameMode === 'FREE_KICK_CHALLENGE';
    this.stadium.trophyGroup.visible = false;
    this.stadium.clearVanishingSpray();

    this.homeScore = 0;
    this.awayScore = 0;
    this.homeYellows = 0;
    this.awayYellows = 0;
    this.homeReds = 0;
    this.awayReds = 0;
    this.half = 1;
    this.matchClockSec = 0;

    this.spawnTeams(this.teamSize);

    if (this.gameMode === 'PENALTY_SHOOTOUT') {
      this.shootoutRound = 1;
      this.shootoutIsUserTurn = true;
      this.shootoutHomeResults = [];
      this.shootoutAwayResults = [];
      this.commentary.announce('월드컵 승부차기 대결이 시작됩니다! 첫 번째 키커가 준비합니다.', 'high');
      this.enterPenaltySetup('HOME');
    } else if (this.gameMode === 'FREE_KICK_CHALLENGE') {
      this.fkChallengeStage = 1;
      this.fkChallengeScore = 0;
      this.setupNextFreeKickChallengeStage();
    } else if (this.gameMode === 'GK_SAVE_CHALLENGE') {
      this.gkChallengeStage = 1;
      this.gkChallengeScore = 0;
      this.setupNextGkSaveChallengeStage();
    } else {
      this.setupKickoff('HOME');
      if (this.gameMode === 'TOURNAMENT') {
        this.commentary.announce(
          `월드컵 8강전! ${this.homeTeam.name} 대 ${this.awayTeam.name}의 경기가 시작됩니다!`,
          'high'
        );
      } else {
        this.commentary.announce(
          `${this.homeTeam.name} 대 ${this.awayTeam.name}, 월드컵 매치 킥오프합니다!`,
          'normal'
        );
      }
    }

    if (this.userRole === 'GOALKEEPER') {
      this.cameraMode = 'GK_BEHIND';
    } else if (this.userRole === 'REFEREE') {
      this.cameraMode = 'BROADCAST';
    } else if (this.cameraMode === 'GK_BEHIND' || this.cameraMode === 'REF_FOLLOW') {
      this.cameraMode = 'BROADCAST';
    }
    this.syncCoopControllers();
    this.updateRoleHUD();
    this.updateCoopHUDLayout();
    this.updateScoreboardHUD();
    this.updateModeSpecificHUD();
    this.sendNetworkInitPayload();
  }

  private setupNextFreeKickChallengeStage(): void {
    const stages: { x: number; z: number; windZ: number; windLabel: string }[] = [
      { x: 30, z: 0, windZ: 0, windLabel: '무풍 (0.0m/s)' },
      { x: 28, z: 9.5, windZ: -2.4, windLabel: '북풍 2.4m/s (좌측 바람)' },
      { x: 27, z: -10.5, windZ: 3.1, windLabel: '남풍 3.1m/s (우측 바람)' },
      { x: 24, z: 13.0, windZ: -4.2, windLabel: '강풍 4.2m/s (강한 좌측 바람)' },
      { x: 22, z: -12.0, windZ: 4.8, windLabel: '돌풍 4.8m/s (최고 난이도!)' }
    ];
    const st = stages[(this.fkChallengeStage - 1) % stages.length];
    this.ball.windForce.set(0, 0, st.windZ);
    this.stadium.challengeRingsGroup.visible = true;

    this.showBanner(
      `🎯 프리킥 챌린지 STAGE ${this.fkChallengeStage}/5`,
      `💨 바람: ${st.windLabel} • 골대 안 타겟 링을 맞히면 보너스 점수!`,
      'banner-setpiece',
      2.5
    );
    this.commentary.announce(
      `프리킥 챌린지 스테이지 ${this.fkChallengeStage}! 바람은 ${st.windLabel}입니다. 골문 구석 타겟을 노려보세요!`,
      'normal'
    );
    this.enterFreeKickSetup('HOME', new THREE.Vector3(st.x, 0, st.z));
    this.updateModeSpecificHUD();
  }

  /**
   * 10-Stage Arcade Goalkeeper Save Challenge:
   * Zero waiting time! Varied mid-range bombs, Brazuca curlers, Jabulani knuckleballs, wing crosses -> headers, 1v1 breakaways, and PKs!
   */
  private setupNextGkSaveChallengeStage(): void {
    this.matchState = 'PLAYING';
    this.gkChallengePrepTimer = 1.05;
    this.gkChallengeFlightTimer = 0;
    this.gkChallengeCrossStagePending = false;
    this.stadium.clearVanishingSpray();
    this.hideSetPiecePanel();

    const gk = this.getHomeGoalkeeper();
    if (gk) {
      gk.resetPose();
      gk.position.set(-Stadium.HALF_LENGTH + 1.35, 0, 0);
      gk.velocity.set(0, 0, 0);
      gk.facingAngle = Math.PI / 2;
      gk.group.position.copy(gk.position);
      this.controlledPlayer = gk;
    }

    // Park HOME outfield players back around midfield so the stage is clean 1vGK / cross drama
    this.homePlayers.forEach((p, idx) => {
      if (p.role === 'GK') return;
      p.position.set(16 + (idx % 3) * 4, 0, (idx - 3) * 5.5);
      p.velocity.set(0, 0, 0);
      p.group.position.copy(p.position);
    });
    this.awayPlayers.forEach((p, idx) => {
      if (p.role === 'GK') {
        p.position.set(Stadium.HALF_LENGTH - 1.4, 0, 0);
      } else {
        p.position.set(-6 + idx * 3.5, 0, (idx - 3) * 6);
      }
      p.velocity.set(0, 0, 0);
      p.group.position.copy(p.position);
    });

    const shooter = this.awayPlayers[this.awayPlayers.length - 1] || this.awayPlayers[0];
    const winger = this.awayPlayers[Math.max(1, this.awayPlayers.length - 2)] || shooter;

    const stageTitles: string[] = [
      'STAGE 1/10 • 정면 중거리 캐논 슛!',
      'STAGE 2/10 • 우측 코너 예리한 감아차기!',
      'STAGE 3/10 • 좌측 사각지대 프리킥 커브!',
      'STAGE 4/10 • 자불라니 공포의 무회전(KNUCKLE) 낙차!',
      'STAGE 5/10 • 우측 윙 크로스 ➡️ 골문 앞 점프 헤딩 슛!',
      'STAGE 6/10 • 좌측 크로스 ➡️ 폭발적인 다이빙 헤딩!',
      'STAGE 7/10 • 1:1 단독 드리블 돌파 (스위퍼 돌진 추천!)',
      'STAGE 8/10 • 페널티킥 11m 심리전 승부!',
      'STAGE 9/10 • 강풍 돌풍 속 장거리 로빙 중거리 슛!',
      'STAGE 10/10 • 👑 FINAL BOSS 초고속 사각지대 강슛!'
    ];

    const stIdx = ((this.gkChallengeStage - 1) % 10) + 1;
    this.ball.windForce.set(0, 0, stIdx === 9 ? 4.4 : 0);

    if (stIdx === 4) {
      this.ball.setBallStyle('jabulani');
    } else if (stIdx === 2 || stIdx === 3) {
      this.ball.setBallStyle('brazuca');
    }

    if (stIdx === 5 || stIdx === 6) {
      // Wing cross into striker header!
      const sideZ = stIdx === 5 ? 18.5 : -18.5;
      winger.position.set(-34, 0, sideZ);
      winger.facingAngle = sideZ > 0 ? Math.PI : 0;
      winger.group.position.copy(winger.position);

      shooter.position.set(-43.2, 0, sideZ > 0 ? -1.8 : 1.8);
      shooter.facingAngle = -Math.PI / 2;
      shooter.group.position.copy(shooter.position);

      this.ball.placeAt(winger.position.x - 0.6, winger.position.z);
      this.ball.ownerId = winger.id;
      this.gkChallengeCrossStagePending = true;
    } else if (stIdx === 7) {
      // 1v1 breakaway dribble!
      shooter.position.set(-25.5, 0, 1.5);
      shooter.facingAngle = -Math.PI / 2;
      shooter.group.position.copy(shooter.position);
      this.ball.placeAt(-26.3, 1.5);
      this.ball.ownerId = shooter.id;
      this.gkChallengePrepTimer = 0.25;
    } else if (stIdx === 8) {
      // 11m Penalty spot showdown
      shooter.position.set(-Stadium.PENALTY_SPOT_X + 1.8, 0, 0);
      shooter.facingAngle = -Math.PI / 2;
      shooter.group.position.copy(shooter.position);
      this.ball.placeAt(-Stadium.PENALTY_SPOT_X, 0);
      this.ball.ownerId = shooter.id;
    } else {
      const spots: Record<number, [number, number]> = {
        1: [-30, 0],
        2: [-28, 8.5],
        3: [-27, -9.2],
        4: [-26, 1.2],
        9: [-25, -7.5],
        10: [-29, 4.5]
      };
      const [sx, sz] = spots[stIdx] || [-28, 0];
      shooter.position.set(sx + 1.4, 0, sz);
      shooter.facingAngle = -Math.PI / 2;
      shooter.group.position.copy(shooter.position);
      this.ball.placeAt(sx, sz);
      this.ball.ownerId = shooter.id;
    }

    const title = stageTitles[stIdx - 1];
    this.showBanner(
      `🧤 ${title}`,
      `현재 점수: ${this.gkChallengeScore} PT (최고: ${this.career.stats.bestGkChallengeScore} PT) • Space/J 다이빙 · K 캐치!`,
      'banner-setpiece',
      2.1
    );
    this.commentary.announce(`골키퍼 세이브 챌린지 ${title}`, 'normal');
    this.updateScoreboardHUD();
    this.updateModeSpecificHUD();
  }

  private updateGkSaveChallengeStep(dt: number): void {
    const stIdx = ((this.gkChallengeStage - 1) % 10) + 1;
    const shooter = this.awayPlayers[this.awayPlayers.length - 1] || this.awayPlayers[0];
    const winger = this.awayPlayers[Math.max(1, this.awayPlayers.length - 2)] || shooter;

    // 1) Prep countdown before AI fires the stage shot or cross
    if (this.gkChallengePrepTimer > 0) {
      this.gkChallengePrepTimer -= dt;
      if (this.gkChallengePrepTimer <= 0) {
        if (this.gkChallengeCrossStagePending) {
          // Winger lofts an aerial cross straight to the striker's head at (-44, 0)!
          this.gkChallengeCrossStagePending = false;
          const target = new THREE.Vector3(-44.0, 0, shooter.position.z * 0.4);
          const dir = target.sub(winger.position).setY(0).normalize();
          winger.kickAnimTimer = 0.28;
          this.ball.kick(dir, 14.8, 10.6, 0.25, winger.id, 'AWAY', 'LOFTED');
          this.audio.playLoftedPass();
          this.gkChallengeFlightTimer = 0.01;
        } else if (stIdx !== 7) {
          // Fire scripted challenge shot toward HOME goal (-52)!
          const goalX = -Stadium.HALF_LENGTH;
          let targetZ = (Math.random() < 0.5 ? -1 : 1) * (2.5 + Math.random() * 2.1);
          let speed = 26.5;
          let loft = 3.8;
          let spin = 0;
          let knuckle = false;

          if (stIdx === 1) {
            targetZ = (Math.random() - 0.5) * 3.4;
            speed = 25.5;
            loft = 3.2;
          } else if (stIdx === 2) {
            targetZ = 3.9;
            speed = 26.0;
            loft = 4.6;
            spin = -1.35;
          } else if (stIdx === 3) {
            targetZ = -4.0;
            speed = 26.5;
            loft = 5.0;
            spin = 1.4;
          } else if (stIdx === 4) {
            targetZ = (Math.random() - 0.5) * 3.6;
            speed = 29.5;
            loft = 4.4;
            knuckle = true;
          } else if (stIdx === 8) {
            targetZ = (Math.random() < 0.5 ? -1 : 1) * 3.8;
            speed = 28.0;
            loft = 3.4;
          } else if (stIdx === 9) {
            targetZ = -3.2;
            speed = 27.5;
            loft = 6.2;
            spin = 0.65;
          } else if (stIdx === 10) {
            targetZ = (Math.random() < 0.5 ? -1 : 1) * 4.35;
            speed = 32.0;
            loft = 4.8;
            spin = -Math.sign(targetZ) * 1.1;
          }

          const shotDir = new THREE.Vector3(goalX - this.ball.position.x, 0, targetZ - this.ball.position.z).normalize();
          shooter.kickAnimTimer = 0.3;
          this.ball.kick(shotDir, speed, loft, spin, shooter.id, 'AWAY', 'NONE');
          this.ball.isShot = true;
          this.ball.isKnuckleShot = knuckle;
          this.audio.playKick(0.95);
          this.gkChallengeFlightTimer = 0.01;
        } else {
          this.gkChallengeFlightTimer = 0.01;
        }
      }
      return;
    }

    // 2) Track active ball flight / save / timeout
    if (this.gkChallengeFlightTimer > 0) {
      this.gkChallengeFlightTimer += dt;
      const gk = this.getHomeGoalkeeper();
      const gkCaught = gk && this.ball.ownerId === gk.id;
      const parriedSafe =
        this.gkChallengeFlightTimer > 0.45 &&
        this.ball.ownerId === null &&
        (this.ball.velocity.x > 1.5 ||
          Math.abs(this.ball.position.z) > Stadium.HALF_WIDTH - 1 ||
          this.ball.position.x < -Stadium.HALF_LENGTH - 0.5 ||
          this.ball.velocity.length() < 1.8);

      if (gkCaught || parriedSafe || this.gkChallengeFlightTimer > 4.4) {
        const pts = gkCaught ? 220 + this.gkSaveStreak * 25 : 150 + this.gkSaveStreak * 20;
        this.gkChallengeScore += pts;
        this.career.recordGkChallengeScore(this.gkChallengeScore);
        this.career.recordSaveStreak(this.gkSaveStreak);
        this.showBanner(
          gkCaught ? `🧤 완벽 캐칭 성공! +${pts} PT!` : `🧤 슈퍼 세이브 방어! +${pts} PT!`,
          `스테이지 ${stIdx}/10 클리어! 누적: ${this.gkChallengeScore} PT (최고: ${this.career.stats.bestGkChallengeScore} PT)`,
          'banner-goal',
          1.7
        );
        this.advanceGkChallengeStage();
      }
    }
  }

  private advanceGkChallengeStage(concededGoal: boolean = false): void {
    if (concededGoal) {
      this.showBanner(
        `😢 실점 (+0 PT)`,
        `연속 선방이 초기화되었습니다. 다음 슈팅에 집중하세요! (현재: ${this.gkChallengeScore} PT)`,
        'banner-red',
        1.7
      );
    }
    this.gkChallengeStage++;
    if (this.gkChallengeStage > 10) {
      this.career.recordGkChallengeScore(this.gkChallengeScore);
      this.showBanner(
        `🏆 골키퍼 10연속 챌린지 완주! (${this.gkChallengeScore} PT)`,
        `역대 최고 기록: ${this.career.stats.bestGkChallengeScore} PT • 새로운 10라운드가 시작됩니다!`,
        'banner-goal',
        3.2
      );
      this.gkChallengeStage = 1;
      this.gkChallengeScore = 0;
    }
    this.setupNextGkSaveChallengeStage();
  }

  private spawnTeams(size: 5 | 7 | 11): void {
    for (const p of this.players) {
      this.scene.remove(p.group);
    }
    this.players = [];
    this.homePlayers = [];
    this.awayPlayers = [];

    const positions: Record<5 | 7 | 11, { x: number; z: number; rosterIdx: number }[]> = {
      5: [
        { x: -49.5, z: 0, rosterIdx: 0 },
        { x: -30, z: -10, rosterIdx: 1 },
        { x: -30, z: 10, rosterIdx: 3 },
        { x: -16, z: 0, rosterIdx: 6 },
        { x: -6, z: 0, rosterIdx: 10 }
      ],
      7: [
        { x: -49.5, z: 0, rosterIdx: 0 },
        { x: -34, z: -12, rosterIdx: 1 },
        { x: -34, z: 12, rosterIdx: 3 },
        { x: -20, z: -15, rosterIdx: 5 },
        { x: -19, z: 0, rosterIdx: 6 },
        { x: -20, z: 15, rosterIdx: 8 },
        { x: -7, z: 0, rosterIdx: 10 }
      ],
      11: [
        { x: -49.5, z: 0, rosterIdx: 0 },
        { x: -36, z: -20, rosterIdx: 3 },
        { x: -38, z: -7, rosterIdx: 1 },
        { x: -38, z: 7, rosterIdx: 2 },
        { x: -36, z: 20, rosterIdx: 4 },
        { x: -22, z: -16, rosterIdx: 5 },
        { x: -21, z: 0, rosterIdx: 7 },
        { x: -22, z: 16, rosterIdx: 6 },
        { x: -10, z: -18, rosterIdx: 8 },
        { x: -7, z: 0, rosterIdx: 9 },
        { x: -10, z: 18, rosterIdx: 10 }
      ]
    };

    const baseTemplate = positions[size];
    // Apply Formation Preset tactical shape adjustments (4-3-3 Balanced / 4-4-2 Counter / 3-4-3 Attack)
    const template = baseTemplate.map((slot, idx) => {
      if (idx === 0) return slot; // GK stays on goal line
      let dx = 0;
      let zScale = 1.0;
      if (this.formation === 'COUNTER_442') {
        dx = slot.x < -25 ? -3.2 : slot.x > -14 ? 2.5 : -2.2;
        zScale = 0.92;
      } else if (this.formation === 'ATTACK_343') {
        dx = slot.x < -25 ? 4.2 : 5.5;
        zScale = 1.12;
      }
      return {
        x: THREE.MathUtils.clamp(slot.x + dx, -47, -4.5),
        z: THREE.MathUtils.clamp(slot.z * zScale, -26, 26),
        rosterIdx: slot.rosterIdx
      };
    });

    template.forEach((slot, idx) => {
      const profile = this.homeTeam.roster[slot.rosterIdx] || this.homeTeam.roster[0];
      const p = new Player(
        this.scene,
        `HOME_${idx}`,
        'HOME',
        this.homeTeam,
        profile,
        slot.x,
        slot.z
      );
      this.players.push(p);
      this.homePlayers.push(p);
    });

    template.forEach((slot, idx) => {
      const profile = this.awayTeam.roster[slot.rosterIdx] || this.awayTeam.roster[0];
      const p = new Player(
        this.scene,
        `AWAY_${idx}`,
        'AWAY',
        this.awayTeam,
        profile,
        -slot.x,
        -slot.z
      );
      this.players.push(p);
      this.awayPlayers.push(p);
    });

    const initialCtrl = this.homePlayers[this.homePlayers.length - 1];
    this.controlledPlayer = initialCtrl;
    this.controlledPlayer2 =
      this.homePlayers.length >= 3 ? this.homePlayers[this.homePlayers.length - 2] : null;
    this.syncCoopControllers();
  }

  public getHomeGoalkeeper(): Player | null {
    return this.homePlayers.find((p) => p.role === 'GK' && !p.isSentOff) || null;
  }

  public setUserRole(role: UserPlayRole, showNotice: boolean = true): void {
    this.userRole = role;
    this.controls.userRole = role;
    this.referee.isUserControlled = role === 'REFEREE';

    // Clear pending referee overlay if leaving REFEREE role
    if (role !== 'REFEREE') {
      this.pendingRefIncident = null;
      this.hideRefDecisionPanel();
      this.refIncidentBeacon.visible = false;
      if (this.matchState === 'REF_VAR_DECISION') {
        this.restoreRefVarSnapshot();
        this.matchState = 'PLAYING';
      }
    }

    if (role !== 'GOALKEEPER') {
      this.gkShotTargetMesh.visible = false;
    }

    if (role === 'GOALKEEPER') {
      this.cameraMode = 'GK_BEHIND';
      if (this.coopMode === 'LOCAL_COOP') {
        this.coopMode = 'SOLO';
        this.controls.isLocalCoop = false;
      }
    } else if (role === 'REFEREE') {
      if (this.cameraMode === 'GK_BEHIND' || this.cameraMode === 'THIRD_PERSON') {
        this.cameraMode = 'BROADCAST';
      }
      if (this.coopMode === 'LOCAL_COOP') {
        this.coopMode = 'SOLO';
        this.controls.isLocalCoop = false;
      }
    } else {
      if (this.cameraMode === 'GK_BEHIND' || this.cameraMode === 'REF_FOLLOW') {
        this.cameraMode = 'BROADCAST';
      }
    }

    this.syncCoopControllers();
    this.updateRoleHUD();
    this.updateCoopHUDLayout();
    this.updateModeSpecificHUD();
    this.updateRefereeStatusHUD();

    if (showNotice) {
      if (role === 'GOALKEEPER') {
        const gk = this.getHomeGoalkeeper();
        this.showBanner(
          `🧤 골키퍼 모드 ON! (${gk?.starName || 'GK'})`,
          '골대 뒤 백뷰 시점! Space/J: 다이빙 세이브 • K: 캐치/쓰로우 • L: 자동정렬/롱킥 • Shift: 스위퍼 돌진',
          'banner-clean',
          3.0
        );
        this.commentary.announce(
          `골키퍼 모드로 전환되었습니다! 골문 최후의 보루 ${gk?.starName || ''} 선수가 되어 슈팅을 막아내세요!`,
          'high'
        );
      } else if (role === 'REFEREE') {
        this.showBanner(
          '👨‍⚖️ 주심(심판) 모드 ON! (FIFA 주심 시뮬레이터)',
          '직접 이동하며 파울·어드밴티지·옐로/레드카드·시뮬레이션·VAR·스프레이를 직접 판정하세요!',
          'banner-yellow',
          3.2
        );
        this.commentary.announce(
          '당신이 월드컵 주심이 되었습니다! 양 팀 AI 경기를 직접 관장하며 공정하고 날카로운 판정을 내려주세요!',
          'high'
        );
      } else {
        this.showBanner(
          '⚽ 필드 선수 모드 전환',
          '국가대표 필드 플레이어를 직접 조작하여 경기를 펼칩니다!',
          'banner-setpiece',
          1.9
        );
      }
    }
  }

  public cycleUserRole(): UserPlayRole {
    const order: UserPlayRole[] = ['PLAYER', 'GOALKEEPER', 'REFEREE'];
    const next = order[(order.indexOf(this.userRole) + 1) % order.length];
    this.setUserRole(next, true);
    return next;
  }

  public toggleGkFastForward(): boolean {
    this.gkFastForward = !this.gkFastForward;
    this.updateRoleHUD();
    this.showBanner(
      this.gkFastForward ? '⚡ 골키퍼 2배속 대기스킵 ON' : '⏱️ 골키퍼 1배속 정상 속도',
      this.gkFastForward
        ? '공이 상대 진영에 있을 때 2x 속도로 빠르게 진행하고, 역습 시 자동으로 1x로 돌아옵니다!'
        : '전체 경기를 1배속으로 플레이합니다.',
      'banner-setpiece',
      1.8
    );
    return this.gkFastForward;
  }

  public updateRoleHUD(): void {
    const rolePill = document.getElementById('hud-role-status');
    const quickRoleBtn = document.getElementById('btn-quick-role');
    const gkFfBtn = document.getElementById('btn-gk-fastfwd');
    const camBtn = document.getElementById('btn-quick-cam');
    const p1Tag = document.getElementById('p1-joy-tag');

    if (rolePill) {
      rolePill.classList.remove('role-gk', 'role-ref');
      if (this.userRole === 'GOALKEEPER') {
        const holdTag = this.gkHoldBallTimer > 0 ? ` • 배급 ${this.gkHoldBallTimer.toFixed(1)}s` : '';
        rolePill.textContent = `🧤 골키퍼 (선방 ${this.gkSavesCount} • 연속 ${this.gkSaveStreak}${holdTag})`;
        rolePill.classList.add('role-gk');
      } else if (this.userRole === 'REFEREE') {
        rolePill.textContent = `👨‍⚖️ 주심 ${this.refRating.toFixed(1)} (정심 ${this.refCorrectCalls} / 오심 ${this.refWrongCalls})`;
        rolePill.classList.add('role-ref');
      } else {
        rolePill.textContent = this.acePlayerLock ? '🌟 역할: 에이스고정' : '⚽ 역할: 선수 (터치 전환)';
      }
    }

    if (quickRoleBtn) {
      quickRoleBtn.textContent =
        this.userRole === 'GOALKEEPER'
          ? '🧤 골키퍼'
          : this.userRole === 'REFEREE'
          ? '👨‍⚖️ 심판'
          : this.acePlayerLock
          ? '🌟 에이스'
          : '⚽ 선수';
    }

    if (gkFfBtn) {
      const showFf =
        (this.userRole === 'GOALKEEPER' || this.isAsymGkCoop) &&
        this.gameMode !== 'GK_SAVE_CHALLENGE';
      gkFfBtn.classList.toggle('hidden', !showFf);
      gkFfBtn.classList.toggle('ff-active', this.gkFastForward);
      gkFfBtn.textContent = this.gkFastForward ? '⚡ 2x 대기스킵 ON' : '⚡ 2x 대기스킵 OFF';
    }

    if (camBtn) {
      const labelMap: Record<CameraMode, string> = {
        BROADCAST: '🎥 중계뷰',
        THIRD_PERSON: '🎥 3인칭뷰',
        WIDE: '🎥 와이드뷰',
        GK_BEHIND: '🎥 골키퍼뷰',
        REF_FOLLOW: '🎥 주심뷰'
      };
      camBtn.textContent = labelMap[this.cameraMode] || '🎥 중계뷰';
    }

    if (p1Tag && !this.hasActiveSecondHuman) {
      if (this.userRole === 'GOALKEEPER') {
        p1Tag.textContent = '골키퍼 이동/다이빙 방향 (WASD·터치)';
      } else if (this.userRole === 'REFEREE') {
        p1Tag.textContent = '주심 이동/위치 선정 (WASD·터치)';
      } else {
        p1Tag.textContent = this.acePlayerLock
          ? '🌟 에이스 고정 조작 (WASD·패스콜)'
          : '이동 / 조준 (WASD·터치)';
      }
    }
  }

  public syncCoopControllers(): void {
    // Referee Mode: all players on both teams are AI-controlled
    if (this.userRole === 'REFEREE') {
      this.controlledPlayer = null;
      this.controlledPlayer2 = null;
      for (const p of this.players) {
        p.controllerSlot = 'NONE';
      }
      return;
    }

    // Goalkeeper Mode (Solo GK): lock P1 strictly on HOME GK
    if (this.userRole === 'GOALKEEPER') {
      const gk = this.getHomeGoalkeeper();
      this.controlledPlayer = gk;
      this.controlledPlayer2 = null;
      for (const p of this.players) {
        p.controllerSlot = p === gk ? 'P1' : 'NONE';
      }
      return;
    }

    const validHomeOutfield = this.homePlayers.filter((p) => !p.isSentOff && p.role !== 'GK');
    const validAwayOutfield = this.awayPlayers.filter((p) => !p.isSentOff && p.role !== 'GK');

    // Ace 1-Player Lock: keep P1 pinned on HOME's star forward
    if (this.acePlayerLock && validHomeOutfield.length > 0) {
      this.controlledPlayer = validHomeOutfield[validHomeOutfield.length - 1];
    } else if (
      !this.controlledPlayer ||
      this.controlledPlayer.isSentOff ||
      this.controlledPlayer.role === 'GK' ||
      this.controlledPlayer.team !== 'HOME'
    ) {
      this.controlledPlayer = validHomeOutfield[validHomeOutfield.length - 1] || this.homePlayers[0] || null;
    }

    if (this.isVersus2P) {
      // 1P controls HOME, 2P controls AWAY!
      if (
        !this.controlledPlayer2 ||
        this.controlledPlayer2.isSentOff ||
        this.controlledPlayer2.role === 'GK' ||
        this.controlledPlayer2.team !== 'AWAY'
      ) {
        this.controlledPlayer2 =
          validAwayOutfield[validAwayOutfield.length - 1] || this.awayPlayers[0] || null;
      }
    } else if (this.isAsymGkCoop) {
      // 1P controls HOME Outfield, 2P controls HOME Goalkeeper!
      this.controlledPlayer2 = this.getHomeGoalkeeper();
    } else if (this.isCoopActive) {
      if (
        !this.controlledPlayer2 ||
        this.controlledPlayer2.isSentOff ||
        this.controlledPlayer2.role === 'GK' ||
        this.controlledPlayer2.team !== 'HOME' ||
        this.controlledPlayer2 === this.controlledPlayer
      ) {
        const candidates = validHomeOutfield.filter((p) => p !== this.controlledPlayer);
        if (candidates.length > 0) {
          candidates.sort(
            (a, b) => a.position.distanceTo(this.ball.position) - b.position.distanceTo(this.ball.position)
          );
          this.controlledPlayer2 = candidates[0];
        } else {
          this.controlledPlayer2 = null;
        }
      }
    } else {
      this.controlledPlayer2 = null;
    }

    for (const p of this.players) {
      if (p === this.controlledPlayer) {
        p.controllerSlot = 'P1';
      } else if (this.hasActiveSecondHuman && p === this.controlledPlayer2) {
        p.controllerSlot = 'P2';
      } else {
        p.controllerSlot = 'NONE';
      }
    }
  }

  public setControlledPlayer(player: Player): void {
    if (this.userRole === 'REFEREE') {
      this.syncCoopControllers();
      return;
    }
    if (this.userRole === 'GOALKEEPER') {
      if (player.role === 'GK' && player.team === 'HOME') {
        this.controlledPlayer = player;
      }
      this.syncCoopControllers();
      return;
    }
    if (this.acePlayerLock || player.team !== 'HOME' || player.isSentOff) {
      this.syncCoopControllers();
      return;
    }
    if (this.isCoopActive && player === this.controlledPlayer2) {
      if (this.controlledPlayer && !this.controlledPlayer.isSentOff && this.controlledPlayer.role !== 'GK') {
        this.syncCoopControllers();
        return;
      }
      this.controlledPlayer2 = null;
    }
    this.controlledPlayer = player;
    this.syncCoopControllers();
  }

  public setControlledPlayer2(player: Player | null): void {
    if (this.isAsymGkCoop) {
      this.syncCoopControllers();
      return;
    }
    if (!player || player.isSentOff || player.role === 'GK') return;
    if (this.isVersus2P) {
      if (player.team !== 'AWAY') return;
      this.controlledPlayer2 = player;
      this.syncCoopControllers();
      return;
    }
    if (player.team !== 'HOME' || player === this.controlledPlayer) {
      return;
    }
    this.controlledPlayer2 = player;
    this.syncCoopControllers();
  }

  private switchToNearestHomePlayer(slot: 'P1' | 'P2' = 'P1'): void {
    if (slot === 'P1' && this.acePlayerLock) return;
    if (slot === 'P2' && this.isAsymGkCoop) return;

    const targetTeamPool =
      slot === 'P2' && this.isVersus2P ? this.awayPlayers : this.homePlayers;
    const candidates = targetTeamPool.filter((p) => !p.isSentOff && p.role !== 'GK');
    if (candidates.length === 0) return;

    const currentSelf = slot === 'P2' ? this.controlledPlayer2 : this.controlledPlayer;
    const currentPartner = slot === 'P2' ? this.controlledPlayer : this.controlledPlayer2;

    let best: Player | null = null;
    let bestScore = Infinity;
    for (const p of candidates) {
      if (p === currentSelf && candidates.length > 1) continue;
      if (this.isCoopActive && p === currentPartner && candidates.length > 2) continue;
      const d = p.position.distanceTo(this.ball.position);
      if (d < bestScore) {
        bestScore = d;
        best = p;
      }
    }
    if (!best) best = candidates[0];

    if (slot === 'P2') {
      this.setControlledPlayer2(best);
    } else {
      this.setControlledPlayer(best);
    }
  }

  public cycleTacticalStance(): TacticalStance {
    if (this.tacticalStance === 'BALANCED') {
      this.tacticalStance = 'ATTACK';
      this.showBanner('🔥 전술 변경: 총공격 (ALL-OUT ATTACK)', '라인을 높여 공격적으로 침투합니다!', 'banner-setpiece', 1.6);
      this.commentary.announce('감독이 총공격 전술을 지시합니다! 수비 라인이 높게 올라갑니다.', 'normal');
    } else if (this.tacticalStance === 'ATTACK') {
      this.tacticalStance = 'DEFEND';
      this.showBanner('🛡️ 전술 변경: 철벽 수비 (PARK THE BUS)', '수비 라인을 깊게 내려 공간을 차단합니다!', 'banner-clean', 1.6);
      this.commentary.announce('전술을 수비적으로 전환합니다. 위험 지역을 단단히 잠급니다.', 'normal');
    } else {
      this.tacticalStance = 'BALANCED';
      this.showBanner('⚖️ 전술 변경: 밸런스 (BALANCED)', '공수 균형을 유지하며 경기를 운영합니다.', 'banner-setpiece', 1.6);
      this.commentary.announce('공수 밸런스 전술로 전환합니다.', 'low');
    }
    this.updateModeSpecificHUD();
    return this.tacticalStance;
  }

  public setDifficulty(diff: DifficultyLevel, showNotice: boolean = true): void {
    this.difficulty = diff;
    const prof = DIFFICULTY_PROFILES[diff];
    this.updateModeSpecificHUD();
    if (showNotice) {
      this.showBanner(
        `🎚️ AI 난이도 변경: ${prof.labelKo}`,
        prof.descKo,
        diff === 'LEGEND' ? 'banner-red' : diff === 'HARD' ? 'banner-yellow' : 'banner-setpiece',
        1.9
      );
      this.commentary.announce(`게임 난이도가 ${prof.labelKo} 단계로 설정되었습니다.`, 'low');
    }
  }

  public cycleDifficulty(): DifficultyLevel {
    const order: DifficultyLevel[] = ['EASY', 'NORMAL', 'HARD', 'LEGEND'];
    const next = order[(order.indexOf(this.difficulty) + 1) % order.length];
    this.setDifficulty(next, true);
    return next;
  }

  public setPaused(paused: boolean): void {
    this.isPaused = paused;
    const pauseModal = document.getElementById('pause-modal');
    const pauseBtn = document.getElementById('btn-quick-pause');
    const pauseSummary = document.getElementById('pause-match-summary');

    if (pauseModal) {
      pauseModal.classList.toggle('hidden', !paused);
    }
    if (pauseBtn) {
      pauseBtn.textContent = paused ? '▶️ 재개' : '⏸️ 일시정지';
      pauseBtn.classList.toggle('paused-active', paused);
    }
    if (paused && pauseSummary) {
      const clockText = document.getElementById('hud-clock')?.textContent || '00:00';
      const halfText = this.half === 1 ? '전반(1ST)' : '후반(2ND)';
      const ballCfg = WORLD_CUP_BALLS[this.ball.currentBallId];
      const diffProf = DIFFICULTY_PROFILES[this.difficulty];
      pauseSummary.textContent = `${this.homeTeam.flag} ${this.homeTeam.name} ${this.homeScore} : ${this.awayScore} ${this.awayTeam.name} ${this.awayTeam.flag}  •  ${halfText} ${clockText}  •  ${diffProf.shortKo}  •  ⚽ ${ballCfg.name}`;
    }
  }

  public togglePause(): boolean {
    this.setPaused(!this.isPaused);
    return this.isPaused;
  }

  public substituteTiredPlayer(): void {
    const outfield = this.homePlayers.filter((p) => !p.isSentOff && p.role !== 'GK');
    if (outfield.length === 0) return;

    // Find lowest stamina player
    outfield.sort((a, b) => a.stamina - b.stamina);
    const tired = outfield[0];
    const oldName = tired.nameLabel;

    const benchPool = this.homeTeam.bench;
    if (benchPool && benchPool.length > 0) {
      const subProfile = benchPool[this.benchIndex % benchPool.length];
      this.benchIndex++;
      tired.substituteWithBenchProfile(subProfile);

      // Also give a small breather boost to teammates
      for (const p of this.homePlayers) {
        p.stamina = Math.min(100, p.stamina + 25);
      }

      this.showBanner(
        `🔄 선수 교체 완료!`,
        `OUT: ${oldName}  ➡️  IN: ${tired.nameLabel} (체력 100% 충전!)`,
        'banner-clean',
        2.4
      );
      this.commentary.announce(
        `선수 교체가 이루어집니다! ${oldName} 선수가 나가고 벤치에서 ${tired.starName} 선수가 투입됩니다!`,
        'high'
      );
    }
  }

  public setupKickoff(kickoffTeam: 'HOME' | 'AWAY'): void {
    this.matchState = 'KICKOFF';
    this.stateTimer = 0.85;
    this.pendingOffsideReceiverId = null;
    this.ball.resetToCenter();
    this.ball.updateTrajectoryGuide(this.ball.position, new THREE.Vector3(1, 0, 0), 0, 0, 0, false);
    this.stadium.clearVanishingSpray();
    this.hideSetPiecePanel();
    this.replay.clear();

    for (const p of this.players) {
      if (p.isSentOff) continue;
      p.inDefensiveWall = false;
      p.isThrowInTaker = false;
      p.setPieceTarget = null;
      p.fallenTimer = 0;
      p.slideTimer = 0;
      p.celebrationTimer = 0;
      p.velocity.set(0, 0, 0);
      p.position.copy(p.homePosition);
      p.facingAngle = p.team === 'HOME' ? Math.PI / 2 : -Math.PI / 2;
      p.group.position.copy(p.position);
    }

    const strikers = (kickoffTeam === 'HOME' ? this.homePlayers : this.awayPlayers).filter(
      (p) => !p.isSentOff && p.role !== 'GK'
    );
    if (strikers.length > 0) {
      const kicker = strikers[strikers.length - 1];
      kicker.position.set(kickoffTeam === 'HOME' ? -1.2 : 1.2, 0, 0);
      kicker.group.position.copy(kicker.position);
      this.ball.ownerId = kicker.id;
      if (kickoffTeam === 'HOME') {
        this.setControlledPlayer(kicker);
      } else if (this.isVersus2P) {
        this.setControlledPlayer2(kicker);
      }
    }

    this.referee.resetPosition(0, -11.0);
  }

  public triggerInstantFreeKick(spotX: number = 28, spotZ: number = 7.5): void {
    this.audio.playWhistle('foul');
    this.showBanner(
      'FREE KICK 🎯 (배니싱 스프레이 마킹)',
      '프리킥 세트피스 모드 (조이스틱 조준 + 커브 조절 후 슛!)',
      'banner-setpiece',
      2.2
    );
    this.commentary.announce('위험 지역에서 프리킥이 선언됩니다! 심판이 배니싱 스프레이로 수비벽 위치를 표시합니다.', 'high');
    this.enterFreeKickSetup('HOME', new THREE.Vector3(spotX, 0, spotZ));
  }

  public triggerInstantPenaltyKick(attackingTeam: 'HOME' | 'AWAY' = 'HOME'): void {
    this.audio.playWhistle('foul');
    this.showBanner(
      'PENALTY KICK 🥅',
      attackingTeam === 'HOME'
        ? '페널티킥 선언! 골대 타겟을 조준하고 슛 버튼을 누르세요!'
        : '상대 팀 페널티킥! 골키퍼 다이빙 방향을 선택하세요!',
      'banner-penalty',
      2.4
    );
    this.commentary.announce('페널티킥이 선언됩니다! 키커와 골키퍼의 숨막히는 일대일 승부입니다!', 'high');
    this.enterPenaltySetup(attackingTeam);
  }

  public triggerInstantCornerKick(): void {
    this.audio.playWhistle('short');
    const sideZ = Math.random() < 0.5 ? -Stadium.HALF_WIDTH + 0.6 : Stadium.HALF_WIDTH - 0.6;
    this.enterCornerKickSetup('HOME', sideZ);
  }

  public triggerInstantFoulCardDemo(forceRed: boolean = false, useVar: boolean = false): void {
    const activeAway = this.awayPlayers.filter((p) => !p.isSentOff && p.role !== 'GK');
    const activeHome = this.homePlayers.filter((p) => !p.isSentOff && p.role !== 'GK');
    if (activeAway.length === 0 || activeHome.length === 0) return;

    const offender = activeAway[0];
    const victim = this.controlledPlayer && !this.controlledPlayer.isSentOff ? this.controlledPlayer : activeHome[0];

    const isInsideBox = useVar ? true : Math.random() < 0.38;
    const foulX = isInsideBox ? 40.5 : 29.0;
    const foulZ = (Math.random() - 0.5) * 14;

    victim.position.set(foulX, 0, foulZ);
    offender.position.set(foulX - 0.8, 0, foulZ + 0.5);
    this.ball.placeAt(foulX + 0.6, foulZ);

    let cardType: CardType = 'YELLOW';
    if (forceRed) {
      cardType = offender.yellowCards >= 1 ? 'SECOND_YELLOW_RED' : 'DIRECT_RED';
    } else if (offender.yellowCards >= 1) {
      cardType = 'SECOND_YELLOW_RED';
    }

    this.commitFoul({
      offenderId: offender.id,
      offenderTeam: offender.team,
      victimId: victim.id,
      foulPosition: victim.position.clone(),
      isPenaltyBox: isInsideBox,
      cardType,
      reasonKo: forceRed ? '위험한 후방 깊숙한 백태클 반칙!' : '거친 슬라이딩 태클 반칙!',
      severity: forceRed ? 0.95 : 0.65,
      useVarCheck: useVar
    });
  }

  private commitFoul(decision: FoulDecision): void {
    this.activeFoul = decision;
    this.pendingOffsideReceiverId = null;
    this.ball.ownerId = null;
    this.ball.velocity.multiplyScalar(0.15);

    const offender = this.players.find((p) => p.id === decision.offenderId);
    const victim = this.players.find((p) => p.id === decision.victimId);

    if (victim) {
      victim.triggerFallDown(3.8);
    }
    if (offender) {
      offender.slideTimer = 0;
      offender.velocity.set(0, 0, 0);
    }

    this.audio.playWhistle('foul');
    this.audio.playTackleHit(true);

    // Optional Dramatic VAR Check before final card/penalty declaration!
    if (decision.useVarCheck) {
      this.matchState = 'VAR_REVIEW';
      this.stateTimer = 2.6;
      this.showBanner(
        '📺 VAR CHECKING... (비디오 판독 진행 중)',
        '페널티 박스 내 반칙 및 카드 수위를 주심이 온필드 리뷰로 확인하고 있습니다...',
        'banner-setpiece',
        2.5
      );
      this.commentary.announce('잠시만요! 주심이 VAR 비디오 판독 시그널을 그립니다! 온필드 리뷰가 진행됩니다.', 'high');
      return;
    }

    this.finalizeFoulAndShowCard(decision);
  }

  private finalizeFoulAndShowCard(decision: FoulDecision): void {
    this.matchState = 'FOUL_CINEMATIC';
    this.stateTimer = 3.4;
    this.cardSoundPlayed = false;
    this.secondCardSoundPlayed = false;

    const offender = this.players.find((p) => p.id === decision.offenderId);

    if (offender) {
      if (decision.cardType === 'YELLOW') {
        offender.yellowCards = 1;
        if (offender.team === 'HOME') this.homeYellows++;
        else this.awayYellows++;
      } else if (decision.cardType === 'SECOND_YELLOW_RED') {
        offender.yellowCards = 2;
        offender.redCard = true;
        if (offender.team === 'HOME') {
          this.homeYellows++;
          this.homeReds++;
        } else {
          this.awayYellows++;
          this.awayReds++;
        }
      } else if (decision.cardType === 'DIRECT_RED') {
        offender.redCard = true;
        if (offender.team === 'HOME') this.homeReds++;
        else this.awayReds++;
      }
    }

    this.referee.startFoulSequence(decision.cardType);

    const offenderLabel = offender ? `${offender.teamConfig.flag} ${offender.nameLabel}` : decision.offenderId;
    const nextSetPieceText = decision.isPenaltyBox ? '➡️ 페널티킥(PK) 선언!' : '➡️ 프리킥(FK) 선언!';

    let title = `📢 파울 선언! (FOUL)`;
    let bannerClass = 'banner-foul';
    if (decision.cardType === 'YELLOW') {
      title = `🟨 옐로카드 경고! (${offenderLabel})`;
      bannerClass = 'banner-yellow';
      this.commentary.announce(`주심이 달려와 ${offender?.starName || ''} 선수에게 옐로카드를 꺼내듭니다!`, 'high');
    } else if (decision.cardType === 'SECOND_YELLOW_RED') {
      title = `🟨🟥 경고 누적 퇴장! (${offenderLabel})`;
      bannerClass = 'banner-red';
      this.commentary.announce(`경고 누적입니다! 옐로카드에 이어 레드카드가 선언되며 퇴장당합니다!`, 'high');
    } else if (decision.cardType === 'DIRECT_RED') {
      title = `🟥 다이렉트 레드카드 퇴장! (${offenderLabel})`;
      bannerClass = 'banner-red';
      this.commentary.announce(`아, 위험한 반칙! 주심이 주저 없이 다이렉트 레드카드를 들어 올립니다! 퇴장입니다!`, 'high');
    }

    this.showBanner(title, `${decision.reasonKo}  •  ${nextSetPieceText}`, bannerClass, 3.3);
    this.updateScoreboardHUD();
  }

  public enterFreeKickSetup(attackingTeam: 'HOME' | 'AWAY', spot: THREE.Vector3): void {
    this.matchState = 'FREE_KICK_SETUP';
    this.setPieceTeam = attackingTeam;
    this.aiSetPieceTimer = 1.8;

    const clampedX = THREE.MathUtils.clamp(spot.x, -44, 44);
    const clampedZ = THREE.MathUtils.clamp(spot.z, -28, 28);
    this.ball.placeAt(clampedX, clampedZ);

    const goalX = attackingTeam === 'HOME' ? Stadium.HALF_LENGTH : -Stadium.HALF_LENGTH;
    const toGoal = new THREE.Vector3(goalX - clampedX, 0, -clampedZ).normalize();

    this.setPieceAimYaw = Math.atan2(toGoal.x, toGoal.z);
    this.setPieceAimY = 2.1;
    this.controls.setPieceSpin = attackingTeam === 'HOME' ? -0.65 : 0.5;
    const spinSlider = document.getElementById('setpiece-spin-slider') as HTMLInputElement | null;
    if (spinSlider) spinSlider.value = String(this.controls.setPieceSpin);

    const attackers = (attackingTeam === 'HOME' ? this.homePlayers : this.awayPlayers).filter(
      (p) => !p.isSentOff && p.role !== 'GK'
    );
    const defenders = (attackingTeam === 'HOME' ? this.awayPlayers : this.homePlayers).filter(
      (p) => !p.isSentOff && p.role !== 'GK'
    );

    for (const p of this.players) {
      p.inDefensiveWall = false;
      p.isThrowInTaker = false;
      p.fallenTimer = 0;
      p.slideTimer = 0;
      p.velocity.set(0, 0, 0);
    }

    if (attackers.length > 0) {
      const kicker = attackers[attackers.length - 1];
      this.setPieceKicker = kicker;
      kicker.position.set(clampedX - toGoal.x * 1.75, 0, clampedZ - toGoal.z * 1.75);
      kicker.facingAngle = this.setPieceAimYaw;
      kicker.group.position.copy(kicker.position);
      if (attackingTeam === 'HOME') {
        this.setControlledPlayer(kicker);
      } else if (this.isVersus2P) {
        this.setControlledPlayer2(kicker);
      }

      attackers.forEach((p, idx) => {
        if (p === kicker) return;
        const boxX = attackingTeam === 'HOME' ? Math.max(clampedX + 10, 36) : Math.min(clampedX - 10, -36);
        const boxZ = (idx - attackers.length / 2) * 5.5;
        p.position.set(THREE.MathUtils.clamp(boxX, -46, 46), 0, THREE.MathUtils.clamp(boxZ, -22, 22));
        p.group.position.copy(p.position);
      });
    }

    // Form 3-4 player Defensive Wall 9.5m from the ball along the ball-to-goal line
    const wallCount = Math.min(3, defenders.length);
    const wallCenter = new THREE.Vector3(
      clampedX + toGoal.x * 9.5,
      0,
      clampedZ + toGoal.z * 9.5
    );
    const wallPerp = new THREE.Vector3(-toGoal.z, 0, toGoal.x);

    defenders.forEach((d, idx) => {
      if (idx < wallCount) {
        d.inDefensiveWall = true;
        const offset = (idx - (wallCount - 1) / 2) * 0.92;
        d.position.set(
          wallCenter.x + wallPerp.x * offset,
          0,
          wallCenter.z + wallPerp.z * offset
        );
        d.facingAngle = Math.atan2(-toGoal.x, -toGoal.z);
      } else {
        const guardX = attackingTeam === 'HOME' ? 42 : -42;
        const guardZ = (idx - wallCount - 1) * 6;
        d.position.set(guardX, 0, THREE.MathUtils.clamp(guardZ, -16, 16));
        d.facingAngle = Math.atan2(-toGoal.x, -toGoal.z);
      }
      d.group.position.copy(d.position);
    });

    // Show 3D White Foam Vanishing Spray at Ball & Defensive Wall!
    // In Referee Mode, let the user Referee spray it manually (E) before blowing the whistle!
    this.refSprayApplied = this.userRole !== 'REFEREE';
    this.refSetPieceWhistleGranted = this.userRole !== 'REFEREE';
    this.refSetPieceWaitElapsed = 0;

    if (this.userRole !== 'REFEREE') {
      this.stadium.showVanishingSpray(
        this.ball.position,
        wallCenter,
        Math.atan2(wallPerp.z, wallPerp.x)
      );
    } else {
      this.stadium.clearVanishingSpray();
    }

    this.referee.resetPosition(clampedX + toGoal.x * 4.5, clampedZ + (clampedZ > 0 ? -8.5 : 8.5));
    this.referee.facingAngle = Math.atan2(clampedX - this.referee.position.x, clampedZ - this.referee.position.z);

    const showFkPanel =
      (attackingTeam === 'HOME' && this.userRole === 'PLAYER') ||
      (attackingTeam === 'AWAY' && this.isVersus2P);
    this.showSetPiecePanel(showFkPanel, 'FREE_KICK');
    if (this.userRole === 'REFEREE') {
      this.showBanner(
        '👨‍⚖️ 프리킥 세팅 — 주심 진행 대기',
        'E(스프레이)로 9.15m 수비벽 라인을 긋고, Space/J(진행 휘슬)을 불어 킥을 허용하세요!',
        'banner-yellow',
        3.2
      );
    } else if (attackingTeam === 'AWAY' && (this.userRole === 'GOALKEEPER' || this.isAsymGkCoop)) {
      this.showBanner(
        '🧱 수비벽 위치 조절 가능!',
        '키커가 슛하기 전 좌/우 방향키(조이스틱)로 수비벽 위치를 미세 조정하세요!',
        'banner-clean',
        2.4
      );
    }
  }

  public enterCornerKickSetup(attackingTeam: 'HOME' | 'AWAY', cornerZ: number): void {
    this.matchState = 'CORNER_KICK_SETUP';
    this.setPieceTeam = attackingTeam;
    this.aiSetPieceTimer = 1.7;
    this.stadium.clearVanishingSpray();

    const cornerX = attackingTeam === 'HOME' ? Stadium.HALF_LENGTH - 0.5 : -Stadium.HALF_LENGTH + 0.5;
    const clampedZ = cornerZ > 0 ? Stadium.HALF_WIDTH - 0.5 : -Stadium.HALF_WIDTH + 0.5;
    this.ball.placeAt(cornerX, clampedZ);

    const targetBoxX = attackingTeam === 'HOME' ? 43.0 : -43.0;
    const toBox = new THREE.Vector3(targetBoxX - cornerX, 0, -clampedZ).normalize();
    this.setPieceAimYaw = Math.atan2(toBox.x, toBox.z);
    this.controls.setPieceElevation = 0.78;
    this.controls.setPieceSpin = clampedZ > 0 ? 0.85 : -0.85;

    const line = clampedZ < 0 ? this.northLinesman : this.southLinesman;
    line.raiseFlag('CORNER KICK!', 2.5);

    const attackers = (attackingTeam === 'HOME' ? this.homePlayers : this.awayPlayers).filter(
      (p) => !p.isSentOff && p.role !== 'GK'
    );
    const defenders = (attackingTeam === 'HOME' ? this.awayPlayers : this.homePlayers).filter(
      (p) => !p.isSentOff && p.role !== 'GK'
    );

    for (const p of this.players) {
      p.inDefensiveWall = false;
      p.isThrowInTaker = false;
      p.velocity.set(0, 0, 0);
    }

    if (attackers.length > 0) {
      const kicker = attackers[0];
      this.setPieceKicker = kicker;
      kicker.position.set(cornerX - toBox.x * 1.4, 0, clampedZ - toBox.z * 1.4);
      kicker.facingAngle = this.setPieceAimYaw;
      kicker.group.position.copy(kicker.position);
      if (attackingTeam === 'HOME') this.setControlledPlayer(kicker);
      else if (this.isVersus2P) this.setControlledPlayer2(kicker);

      // Put remaining attackers inside the box for headers!
      attackers.slice(1).forEach((p, idx) => {
        p.position.set(targetBoxX + (idx % 2) * 3.5, 0, (idx - 2) * 3.8);
        p.facingAngle = attackingTeam === 'HOME' ? Math.PI / 2 : -Math.PI / 2;
        p.group.position.copy(p.position);
      });
    }

    defenders.forEach((d, idx) => {
      d.position.set(targetBoxX + (attackingTeam === 'HOME' ? 2.5 : -2.5), 0, (idx - 2.5) * 3.2);
      d.group.position.copy(d.position);
    });

    this.refSetPieceWhistleGranted = this.userRole !== 'REFEREE';
    this.refSetPieceWaitElapsed = 0;
    this.showBanner('🚩 CORNER KICK (코너킥)', '골문 앞 동료 머리를 향해 크로스를 올리거나 감아차세요!', 'banner-setpiece', 2.2);
    this.commentary.announce('코너킥 찬스입니다! 골문 앞에 장신 선수들이 대거 몰려듭니다!', 'normal');
    const showCkPanel =
      (attackingTeam === 'HOME' && this.userRole === 'PLAYER' && !(this.acePlayerLock && this.setPieceKicker !== this.controlledPlayer)) ||
      (attackingTeam === 'AWAY' && this.isVersus2P);
    this.showSetPiecePanel(showCkPanel, 'FREE_KICK');
  }

  public enterThrowInSetup(attackingTeam: 'HOME' | 'AWAY', outX: number, outZ: number): void {
    this.matchState = 'THROW_IN_SETUP';
    this.setPieceTeam = attackingTeam;
    this.aiSetPieceTimer = 1.2;

    const clampedX = THREE.MathUtils.clamp(outX, -46, 46);
    const sidelineZ = outZ > 0 ? Stadium.HALF_WIDTH - 0.2 : -Stadium.HALF_WIDTH + 0.2;

    const line = sidelineZ < 0 ? this.northLinesman : this.southLinesman;
    line.raiseFlag('THROW-IN!', 2.0);

    const teamPool = (attackingTeam === 'HOME' ? this.homePlayers : this.awayPlayers).filter(
      (p) => !p.isSentOff && p.role !== 'GK'
    );
    for (const p of this.players) {
      p.isThrowInTaker = false;
      p.velocity.set(0, 0, 0);
    }

    if (teamPool.length > 0) {
      const thrower = teamPool[0];
      this.setPieceKicker = thrower;
      thrower.isThrowInTaker = true;
      thrower.position.set(clampedX, 0, sidelineZ);
      thrower.facingAngle = sidelineZ > 0 ? Math.PI : 0;
      thrower.group.position.copy(thrower.position);
      this.ball.position.set(clampedX, 2.35, sidelineZ);
      this.ball.syncMesh();
      if (attackingTeam === 'HOME') this.setControlledPlayer(thrower);
      else if (this.isVersus2P) this.setControlledPlayer2(thrower);
    }

    this.showBanner('🚩 THROW-IN (스로인)', '패스 또는 슛 버튼을 눌러 동료에게 공을 던지세요!', 'banner-setpiece', 1.6);
    this.commentary.announce('터치라인 아웃! 선심이 깃발을 들며 스로인이 선언됩니다.', 'low');
  }

  public enterPenaltySetup(attackingTeam: 'HOME' | 'AWAY'): void {
    this.matchState = 'PENALTY_SETUP';
    this.setPieceTeam = attackingTeam;
    this.aiSetPieceTimer = 2.1;
    this.userPenaltyDiveChoice = 0;
    this.stadium.clearVanishingSpray();

    const spotX = attackingTeam === 'HOME' ? Stadium.PENALTY_SPOT_X : -Stadium.PENALTY_SPOT_X;
    const goalX = attackingTeam === 'HOME' ? Stadium.HALF_LENGTH : -Stadium.HALF_LENGTH;
    this.ball.placeAt(spotX, 0);

    this.setPieceAimYaw = attackingTeam === 'HOME' ? Math.PI / 2 : -Math.PI / 2;
    this.setPieceAimZ = attackingTeam === 'HOME' ? 2.4 : -2.4;
    this.setPieceAimY = 1.9;
    this.controls.setPieceSpin = 0.25;

    const attackers = (attackingTeam === 'HOME' ? this.homePlayers : this.awayPlayers).filter(
      (p) => !p.isSentOff && p.role !== 'GK'
    );
    const defendingGK = (attackingTeam === 'HOME' ? this.awayPlayers : this.homePlayers).find(
      (p) => p.role === 'GK'
    );

    for (const p of this.players) {
      if (p.isSentOff) continue;
      p.inDefensiveWall = false;
      p.isThrowInTaker = false;
      p.fallenTimer = 0;
      p.slideTimer = 0;
      p.velocity.set(0, 0, 0);
    }

    if (attackers.length > 0) {
      const kicker = attackers[attackers.length - 1];
      this.setPieceKicker = kicker;
      kicker.position.set(spotX + (attackingTeam === 'HOME' ? -2.2 : 2.2), 0, 0);
      kicker.facingAngle = this.setPieceAimYaw;
      kicker.group.position.copy(kicker.position);
      if (attackingTeam === 'HOME') {
        this.setControlledPlayer(kicker);
      } else if (this.isVersus2P) {
        this.setControlledPlayer2(kicker);
      }
    }

    if (defendingGK) {
      defendingGK.position.set(goalX + (attackingTeam === 'HOME' ? -0.4 : 0.4), 0, 0);
      defendingGK.facingAngle = attackingTeam === 'HOME' ? -Math.PI / 2 : Math.PI / 2;
      defendingGK.group.position.copy(defendingGK.position);
      if (attackingTeam === 'AWAY' && !this.isAsymGkCoop && !this.acePlayerLock) {
        this.setControlledPlayer(defendingGK);
      }
    }

    let lineIdx = 0;
    for (const p of this.players) {
      if (p.isSentOff || p === this.setPieceKicker || p.role === 'GK') continue;
      const arcX = attackingTeam === 'HOME' ? 32.0 : -32.0;
      const arcZ = (lineIdx - 5) * 3.1;
      p.position.set(arcX, 0, THREE.MathUtils.clamp(arcZ, -20, 20));
      p.facingAngle = this.setPieceAimYaw;
      p.group.position.copy(p.position);
      lineIdx++;
    }

    this.refSetPieceWhistleGranted = this.userRole !== 'REFEREE';
    this.refSetPieceWaitElapsed = 0;
    this.referee.resetPosition(spotX + (attackingTeam === 'HOME' ? 2.5 : -2.5), -9.5);
    this.referee.facingAngle = Math.atan2(spotX - this.referee.position.x, -this.referee.position.z);

    if (this.userRole === 'REFEREE') {
      this.hideSetPiecePanel();
      this.showBanner(
        '👨‍⚖️ 페널티킥 세팅 — 주심 휘슬 대기',
        'Space/J(진행 휘슬)을 불어 키커의 페널티킥을 시작시키세요!',
        'banner-penalty',
        2.8
      );
    } else if (this.userRole === 'GOALKEEPER' && !(attackingTeam === 'AWAY' && this.isVersus2P)) {
      this.showSetPiecePanel(false, attackingTeam === 'AWAY' ? 'PENALTY_KICK' : 'FREE_KICK');
    } else {
      this.showSetPiecePanel(
        attackingTeam === 'HOME' || (attackingTeam === 'AWAY' && this.isVersus2P),
        'PENALTY_KICK'
      );
    }
  }

  private animate = (): void => {
    requestAnimationFrame(this.animate);

    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastFrameTime) / 1000);
    this.lastFrameTime = now;

    const lobbyEl = document.getElementById('lobby-modal');
    const isLobbyOpen = lobbyEl ? !lobbyEl.classList.contains('hidden') : false;

    if (!this.isPaused && !isLobbyOpen) {
      this.update(dt);
    }
    this.renderer.render(this.scene, this.camera);
    this.renderRadarMinimap();
  };

  private update(dt: number): void {
    this.controls.update(dt);
    this.stadium.update(dt);

    const isSetPiece =
      this.matchState === 'FREE_KICK_SETUP' ||
      this.matchState === 'PENALTY_SETUP' ||
      this.matchState === 'CORNER_KICK_SETUP';
    const setPieceSubMode =
      this.matchState === 'CORNER_KICK_SETUP'
        ? 'CORNER_KICK'
        : this.matchState === 'PENALTY_SETUP'
        ? 'PENALTY_KICK'
        : this.matchState === 'FREE_KICK_SETUP'
        ? 'FREE_KICK'
        : 'NONE';
    const ownerPlayer = this.players.find((p) => p.id === this.ball.ownerId);
    const isDefense = !isSetPiece && ownerPlayer !== undefined && ownerPlayer.team === 'AWAY';
    const p2IsDefense = this.isVersus2P
      ? !isSetPiece && ownerPlayer !== undefined && ownerPlayer.team === 'HOME'
      : isDefense;
    const p2Role: UserPlayRole = this.isAsymGkCoop ? 'GOALKEEPER' : 'PLAYER';
    const isAerialHeaderReady =
      !isSetPiece &&
      !isDefense &&
      this.ball.ownerId === null &&
      (this.ball.position.y >= 1.15 || this.ball.hasAerialDropTarget);
    const isGkOwner =
      this.userRole === 'GOALKEEPER' &&
      this.controlledPlayer !== null &&
      this.ball.ownerId === this.controlledPlayer.id;
    const p2IsGkOwner =
      this.isAsymGkCoop &&
      this.controlledPlayer2 !== null &&
      this.ball.ownerId === this.controlledPlayer2.id;
    const isRefIncident = this.userRole === 'REFEREE' && this.pendingRefIncident !== null;
    const isRefSetPieceWait = this.userRole === 'REFEREE' && isSetPiece;
    const isAceCall =
      this.userRole === 'PLAYER' &&
      this.acePlayerLock &&
      ownerPlayer !== undefined &&
      ownerPlayer.team === 'HOME' &&
      ownerPlayer !== this.controlledPlayer;

    this.controls.setContextMode(
      isDefense,
      isSetPiece,
      isAerialHeaderReady,
      setPieceSubMode,
      this.userRole,
      isGkOwner,
      isRefIncident,
      isRefSetPieceWait,
      p2IsDefense,
      p2Role,
      p2IsGkOwner,
      this.refStoppageActive,
      isAceCall
    );

    const powerBarWrap = document.getElementById('shot-power-wrap');
    const powerBarFill = document.getElementById('shot-power-fill');
    if (powerBarWrap && powerBarFill) {
      const p1Charging = this.controls.isChargingShot;
      const p2Charging = this.hasActiveSecondHuman && this.controls.p2.isChargingShot;
      if (p1Charging || p2Charging) {
        const activePower = p1Charging ? this.controls.shotPower : this.controls.p2.shotPower;
        powerBarWrap.classList.remove('hidden');
        powerBarFill.style.width = `${Math.round(activePower * 100)}%`;
      } else {
        powerBarWrap.classList.add('hidden');
      }
    }

    // Online 2P Guest Mode (Co-op or 1v1 Versus): send local controller input to Host and render replicated state
    if (
      (this.coopMode === 'ONLINE_COOP' || this.coopMode === 'ONLINE_VS') &&
      this.net.role === 'GUEST' &&
      this.net.isConnected
    ) {
      this.net.send({
        t: 'input',
        input: this.controls.consumeLocalAsGuestPacket()
      });
      this.updateGuestVisuals(dt);
      this.updateCamera(dt);
      this.updateRefereeStatusHUD();
      return;
    }

    // Goalkeeper Mode 2x Fast-Forward when ball is deep in opponent's half (automatically returns to 1x when danger approaches!)
    const isGkFastForwardActive =
      this.userRole === 'GOALKEEPER' &&
      this.gkFastForward &&
      this.matchState === 'PLAYING' &&
      this.ball.position.x > 4.0 &&
      !isGkOwner;
    const simDt = isGkFastForwardActive ? Math.min(0.08, dt * 2.0) : dt;

    // Update Assistant Referees (Linesmen) along North & South touchlines
    this.northLinesman.update(simDt, this.awayPlayers, this.ball.position);
    this.southLinesman.update(simDt, this.homePlayers, this.ball.position);

    switch (this.matchState) {
      case 'KICKOFF':
        this.stateTimer -= dt;
        if (this.stateTimer <= 0) {
          this.audio.playWhistle('short');
          this.matchState = 'PLAYING';
        }
        this.updateCamera(dt);
        break;

      case 'PLAYING':
      case 'FREE_KICK_PLAY':
      case 'PENALTY_PLAY':
        this.updateOpenPlay(simDt);
        this.updateCamera(dt);
        break;

      case 'VAR_REVIEW':
        this.stateTimer -= dt;
        this.referee.updateVarSignal(dt);
        this.updateCamera(dt);
        if (this.stateTimer <= 0 && this.activeFoul) {
          this.audio.playWhistle('double');
          this.finalizeFoulAndShowCard(this.activeFoul);
        }
        break;

      case 'REF_VAR_DECISION':
        this.replay.updateVarPlayback(dt, this.ball, this.players, this.referee);
        this.referee.updateVarSignal(dt);
        this.updateCamera(dt);
        // Allow keyboard shortcuts inside VAR review too
        if (this.controls.triggerRefWhistle) {
          this.controls.triggerRefWhistle = false;
          this.handleRefereeDecision('FOUL_NONE');
        } else if (this.controls.triggerRefYellow) {
          this.controls.triggerRefYellow = false;
          this.handleRefereeDecision('YELLOW');
        } else if (this.controls.triggerRefRed) {
          this.controls.triggerRefRed = false;
          this.handleRefereeDecision('RED');
        } else if (this.controls.triggerRefSpecial) {
          this.controls.triggerRefSpecial = false;
          this.handleRefereeDecision('RESUME');
        }
        break;

      case 'FOUL_CINEMATIC':
        this.updateFoulCinematic(dt);
        this.updateCamera(dt);
        break;

      case 'FREE_KICK_SETUP':
      case 'CORNER_KICK_SETUP':
        this.updateFreeKickSetup(dt);
        this.updateCamera(dt);
        break;

      case 'THROW_IN_SETUP':
        this.updateThrowInSetup(dt);
        this.updateCamera(dt);
        break;

      case 'PENALTY_SETUP':
        this.updatePenaltySetup(dt);
        this.updateCamera(dt);
        break;

      case 'GOAL_CELEBRATION':
        this.stateTimer -= dt;
        this.ball.update(dt);
        for (const p of this.players) p.update(dt);
        this.updateCamera(dt);
        if (this.stateTimer <= 0) {
          this.handlePostGoalTransition();
        }
        break;

      case 'REPLAY_PLAYBACK': {
        const stillPlaying = this.replay.updatePlayback(dt, this.ball, this.players, this.referee);
        this.updateCamera(dt);
        if (
          !stillPlaying ||
          this.controls.triggerPass ||
          this.controls.triggerShootWithPower !== null ||
          this.controls.triggerGkCatch ||
          this.controls.triggerGkDive ||
          this.controls.triggerRefWhistle
        ) {
          this.controls.triggerPass = false;
          this.controls.triggerShootWithPower = null;
          this.controls.triggerGkCatch = false;
          this.controls.triggerGkDive = false;
          this.controls.triggerRefWhistle = false;
          document.getElementById('replay-badge')?.classList.add('hidden');
          this.setupKickoff(this.ball.position.x > 0 ? 'AWAY' : 'HOME');
        }
        break;
      }

      case 'TROPHY_CELEBRATION':
        this.stateTimer -= dt;
        for (const p of this.homePlayers) {
          p.celebrationTimer = 1.0;
          p.update(dt);
        }
        this.updateCamera(dt);
        break;

      default:
        this.updateCamera(dt);
        break;
    }

    this.updateGkShotTargetIndicator(dt);
    this.updateRefIncidentBeacon(dt);
    this.updateRefereeStatusHUD();

    if (
      (this.coopMode === 'ONLINE_COOP' || this.coopMode === 'ONLINE_VS') &&
      this.net.role === 'HOST' &&
      this.net.isConnected
    ) {
      this.broadcastNetworkSnapshot(dt);
    }
  }

  private handlePostGoalTransition(): void {
    this.celebratingScorer = null;
    for (const p of this.players) {
      p.resetPose();
    }

    if (this.gameMode === 'PENALTY_SHOOTOUT') {
      this.advancePenaltyShootoutRound(true);
      return;
    }
    if (this.gameMode === 'FREE_KICK_CHALLENGE') {
      this.advanceFreeKickChallenge(true);
      return;
    }
    if (this.gameMode === 'GK_SAVE_CHALLENGE') {
      this.advanceGkChallengeStage(true);
      return;
    }

    // Play Slow-Motion Instant Replay after a goal in Exhibition / Tournament!
    if (this.replay.startPlayback()) {
      this.matchState = 'REPLAY_PLAYBACK';
      document.getElementById('replay-badge')?.classList.remove('hidden');
      this.commentary.announce('방금 터진 환상적인 득점 장면을 슬로우 모션 리플레이로 다시 보시겠습니다!', 'normal');
    } else {
      this.setupKickoff(this.ball.position.x > 0 ? 'AWAY' : 'HOME');
    }
  }

  private advancePenaltyShootoutRound(scored: boolean): void {
    if (this.shootoutIsUserTurn) {
      this.shootoutHomeResults.push(scored ? 'O' : 'X');
      this.shootoutIsUserTurn = false;
      this.updateModeSpecificHUD();
      this.enterPenaltySetup('AWAY');
    } else {
      this.shootoutAwayResults.push(scored ? 'O' : 'X');
      this.shootoutIsUserTurn = true;
      this.shootoutRound++;
      this.updateModeSpecificHUD();

      if (this.shootoutRound > 5 && this.homeScore !== this.awayScore) {
        const won = this.homeScore > this.awayScore;
        this.showBanner(
          won ? '🏆 승부차기 승리!!' : '😢 승부차기 패배',
          `최종 승부차기 스코어 ${this.homeScore} : ${this.awayScore}`,
          won ? 'banner-goal' : 'banner-red',
          3.5
        );
        this.commentary.announce(
          won ? '승부차기 끝에 짜릿한 승리를 거둡니다!' : '아쉽게도 승부차기에서 패배합니다.',
          'high'
        );
        this.shootoutRound = 1;
        this.shootoutHomeResults = [];
        this.shootoutAwayResults = [];
        this.homeScore = 0;
        this.awayScore = 0;
      }
      this.enterPenaltySetup('HOME');
    }
  }

  private advanceFreeKickChallenge(scored: boolean): void {
    if (scored) {
      // Calculate bonus based on corner proximity
      const distCorner = Math.hypot(Math.abs(this.ball.position.z) - 3.8, this.ball.position.y - 2.5);
      const pts = distCorner < 1.6 ? 250 : 120;
      this.fkChallengeScore += pts;
      this.fkChallengeBest = Math.max(this.fkChallengeBest, this.fkChallengeScore);
      this.career.recordFkChallengeScore(this.fkChallengeScore);
      this.showBanner(
        `🎯 CHALLENGE HIT! +${pts} PTS!`,
        `누적 점수: ${this.fkChallengeScore} PT (최고 기록: ${this.fkChallengeBest} PT)`,
        'banner-goal',
        2.2
      );
    } else {
      this.showBanner(
        `💨 프리킥 실패 (+0 PT)`,
        `다음 스테이지로 이동합니다! (현재: ${this.fkChallengeScore} PT)`,
        'banner-foul',
        1.8
      );
    }

    this.fkChallengeStage = (this.fkChallengeStage % 5) + 1;
    if (this.fkChallengeStage === 1) {
      this.fkChallengeScore = 0;
    }
    this.setupNextFreeKickChallengeStage();
  }

  public advanceTournamentStage(): void {
    if (this.tournamentRound === 1) {
      this.tournamentRound = 2;
      this.awayTeam = TEAMS[this.tournamentOpponents[1]] || TEAMS.FRA;
      this.homeScore = 0;
      this.awayScore = 0;
      this.spawnTeams(this.teamSize);
      this.setupKickoff('HOME');
      this.showBanner('🏆 월드컵 4강(준결승) 진출!', `${this.homeTeam.name} vs ${this.awayTeam.name}`, 'banner-goal', 3.0);
      this.commentary.announce(`4강 준결승전에 진출합니다! 상대는 강호 ${this.awayTeam.name}입니다!`, 'high');
    } else if (this.tournamentRound === 2) {
      this.tournamentRound = 3;
      this.awayTeam = TEAMS[this.tournamentOpponents[2]] || TEAMS.ARG;
      this.homeScore = 0;
      this.awayScore = 0;
      this.spawnTeams(this.teamSize);
      this.setupKickoff('HOME');
      this.showBanner('🏆 대망의 월드컵 결승전 (FINAL)!', `${this.homeTeam.name} vs ${this.awayTeam.name}`, 'banner-goal', 3.2);
      this.commentary.announce(`대망의 월드컵 결승전입니다! 우승 트로피를 놓고 마지막 승부가 펼쳐집니다!`, 'high');
    } else {
      // Won the World Cup Final -> Trophy Celebration!
      this.career.recordMatchWin(true);
      this.matchState = 'TROPHY_CELEBRATION';
      this.stateTimer = 8.0;
      this.stadium.trophyGroup.visible = true;
      this.stadium.triggerGoalCrowdCelebration();
      this.audio.playGoalCheer();

      // Gather Home team around the Golden World Cup Trophy at center circle
      this.homePlayers.forEach((p, idx) => {
        const angle = (idx / this.homePlayers.length) * Math.PI * 2;
        p.position.set(Math.cos(angle) * 4.5, 0, Math.sin(angle) * 4.5);
        p.facingAngle = Math.atan2(-p.position.x, -p.position.z);
        p.triggerGoalCelebration(8.0, 'TEAMMATE_CHEER', new THREE.Vector3(0, 0, 0));
        p.group.position.copy(p.position);
      });

      this.showBanner(
        `🏆 WORLD CUP CHAMPIONS!! (${this.homeTeam.name})`,
        `결승전 승리로 황금빛 월드컵 트로피를 들어 올립니다!! 🎉`,
        'banner-goal',
        6.0
      );
      this.commentary.announce(
        `축하합니다! ${this.homeTeam.name} 대표팀이 결승전을 제압하고 월드컵 챔피언에 등극합니다!`,
        'high'
      );
    }
    this.updateScoreboardHUD();
    this.updateModeSpecificHUD();
  }

  private updateOpenPlay(dt: number): void {
    // Record frame for Instant Replay
    this.replay.recordStep(dt, this.ball, this.players, this.referee);

    if (this.gameMode === 'GK_SAVE_CHALLENGE') {
      this.updateGkSaveChallengeStep(dt);
    }

    // Handle Free Kick / Penalty Shootout flight timeout if ball stops or goes far out
    if (this.matchState === 'PENALTY_PLAY' || (this.gameMode === 'FREE_KICK_CHALLENGE' && this.matchState === 'FREE_KICK_PLAY')) {
      this.stateTimer += dt;
      if (this.stateTimer > 3.6 || (this.stateTimer > 1.2 && this.ball.velocity.length() < 1.5)) {
        this.stateTimer = 0;
        if (this.gameMode === 'PENALTY_SHOOTOUT') {
          this.advancePenaltyShootoutRound(false);
          return;
        } else if (this.gameMode === 'FREE_KICK_CHALLENGE') {
          this.advanceFreeKickChallenge(false);
          return;
        } else {
          this.matchState = 'PLAYING';
        }
      }
    }

    // Advance match clock in standard matches (with Referee Stoppage Time & Manual Whistle!)
    if (this.gameMode === 'EXHIBITION' || this.gameMode === 'TOURNAMENT') {
      this.matchClockSec += dt;
      const targetEndSec = this.half === 1 ? this.halfDurationSec : this.halfDurationSec * 2;

      if (this.matchClockSec >= targetEndSec) {
        if (this.userRole === 'REFEREE') {
          if (!this.refStoppageActive) {
            this.refStoppageActive = true;
            this.refStoppageRealTimer = 0;
            this.refStoppageAddedMin = Math.min(
              5,
              1 + Math.floor((this.homeYellows + this.awayYellows + this.refCorrectCalls) * 0.6)
            );
            this.showBanner(
              `⏱️ 추가시간 +${this.refStoppageAddedMin}분! (주심 종료 휘슬 대기)`,
              '공격 흐름이 마무리되면 Space/J(종료 휘슬)을 불어 전·후반을 종료하세요!',
              'banner-yellow',
              2.8
            );
            this.commentary.announce(
              `대기심이 추가시간 ${this.refStoppageAddedMin}분을 들어 올립니다! 이제 종료 타이밍은 주심의 휘슬에 달려 있습니다!`,
              'high'
            );
          } else {
            this.refStoppageRealTimer += dt;
            if (this.refStoppageRealTimer >= 22.0) {
              this.executePeriodEnd(false);
              return;
            }
          }
        } else {
          this.executePeriodEnd(false);
          return;
        }
      }
      this.updateClockHUD();
    }

    if (this.userRole === 'PLAYER') {
      if (this.controls.triggerSwitchPlayer) {
        this.controls.triggerSwitchPlayer = false;
        this.switchToNearestHomePlayer('P1');
      }
      if (this.hasActiveSecondHuman && this.controls.p2.triggerSwitchPlayer) {
        this.controls.p2.triggerSwitchPlayer = false;
        this.switchToNearestHomePlayer('P2');
      }

      const currentOwner = this.players.find((p) => p.id === this.ball.ownerId);
      if (currentOwner) {
        if (
          currentOwner.team === 'HOME' &&
          !this.acePlayerLock &&
          currentOwner !== this.controlledPlayer &&
          currentOwner !== this.controlledPlayer2 &&
          currentOwner.role !== 'GK'
        ) {
          if (this.isCoopActive && this.controlledPlayer && this.controlledPlayer2) {
            const d1 = this.controlledPlayer.position.distanceTo(currentOwner.position);
            const d2 = this.controlledPlayer2.position.distanceTo(currentOwner.position);
            if (d2 < d1) {
              this.setControlledPlayer2(currentOwner);
            } else {
              this.setControlledPlayer(currentOwner);
            }
          } else {
            this.setControlledPlayer(currentOwner);
          }
        } else if (
          currentOwner.team === 'AWAY' &&
          this.isVersus2P &&
          currentOwner !== this.controlledPlayer2 &&
          currentOwner.role !== 'GK'
        ) {
          this.setControlledPlayer2(currentOwner);
        }
      }
    }

    this.syncCoopControllers();

    if (this.userRole === 'PLAYER') {
      if (this.controlledPlayer) {
        this.updateControlledSlotInput('P1', this.controlledPlayer, this.controls, dt);
      }
      if (this.isAsymGkCoop && this.controlledPlayer2) {
        this.updateUserGoalkeeperInput(this.controlledPlayer2, dt, 'P2');
      } else if ((this.isCoopActive || this.isVersus2P) && this.controlledPlayer2) {
        this.updateControlledSlotInput('P2', this.controlledPlayer2, this.controls.p2, dt);
      }
    } else if (this.userRole === 'GOALKEEPER' && this.controlledPlayer) {
      this.updateUserGoalkeeperInput(this.controlledPlayer, dt, 'P1');
    }

    this.turfSprayAccum += dt;
    for (const p of this.players) {
      if (p.isSentOff) continue;
      const isP1 = this.userRole !== 'REFEREE' && p === this.controlledPlayer;
      const isP2 = this.userRole === 'PLAYER' && this.hasActiveSecondHuman && p === this.controlledPlayer2;
      if (!isP1 && !isP2) {
        this.updatePlayerAI(p, dt);
      }
      const sprinting =
        (isP1 && this.controls.isSprinting) || (isP2 && this.controls.p2.isSprinting);
      p.update(dt, sprinting);
      if (p.slideTimer > 0 && this.turfSprayAccum > 0.08) {
        this.stadium.spawnParticles(p.position, 'GRASS', 3);
      }
    }
    if (this.turfSprayAccum > 0.08) {
      this.turfSprayAccum = 0;
    }

    this.checkSlideTacklesAndFouls();
    if (
      this.matchState === 'FOUL_CINEMATIC' ||
      this.matchState === 'VAR_REVIEW' ||
      this.matchState === 'REF_VAR_DECISION'
    ) {
      return;
    }

    this.updateBallPossessionAndDribbling(dt);
    if (this.matchState === 'FREE_KICK_SETUP') return;

    this.ball.update(dt);
    this.checkGoalAndBoundaries();

    if (this.userRole === 'REFEREE') {
      this.updateUserRefereeOpenPlay(dt);
    } else {
      this.referee.updateFollowPlay(dt, this.ball.position, this.ball.velocity, this.players);
    }
  }

  private executePeriodEnd(manualByReferee: boolean): void {
    this.refStoppageActive = false;
    this.refStoppageRealTimer = 0;

    if (manualByReferee) {
      // Check if Referee blew the whistle right in the middle of a dangerous penalty-box attack!
      const inBigChance = Math.abs(this.ball.position.x) > 33.5 && Math.abs(this.ball.position.z) < 19.5;
      if (inBigChance) {
        this.audio.playCrowdBoo();
        this.adjustRefRating(-0.45, false, '결정적 공격 찬스 도중 악마의 종료 휘슬!');
        this.triggerPlayersProtest(this.ball.position.x > 0 ? 'HOME' : 'AWAY');
        this.showBanner(
          '😱 악마의 종료 휘슬!! (평점 -0.45)',
          '결정적인 페널티 박스 공격 도중 휘슬을 불어 선수단과 관중이 폭발합니다!!',
          'banner-red',
          3.0
        );
      } else {
        this.adjustRefRating(0.25, true, '깔끔한 추가시간 종료 휘슬 운영');
      }
    }

    if (this.half === 1) {
      this.half = 2;
      this.matchClockSec = this.halfDurationSec;
      this.audio.playWhistle('double');
      if (!manualByReferee) {
        this.showBanner('HALF TIME ⏱️', '후반전이 곧 시작됩니다 (2ND HALF)', 'banner-setpiece', 2.2);
      }
      this.commentary.announce('전반전이 종료되었습니다. 잠시 후 후반전이 시작됩니다.', 'normal');
      this.setupKickoff('AWAY');
      this.updateScoreboardHUD();
      return;
    }

    this.matchClockSec = 0;
    this.half = 1;
    this.audio.playWhistle('fulltime');

    if (this.homeScore > this.awayScore && this.userRole !== 'REFEREE') {
      this.career.recordMatchWin(false);
    }

    if (this.userRole === 'REFEREE') {
      this.career.recordRefereeMatch(this.refRating);
      this.showRefereeMatchReport();
      this.setupKickoff('HOME');
      this.updateScoreboardHUD();
      return;
    }
    if (this.gameMode === 'TOURNAMENT' && this.homeScore >= this.awayScore) {
      this.advanceTournamentStage();
      return;
    }
    this.showBanner(
      `FULL TIME 🏁 (${this.homeScore} : ${this.awayScore})`,
      this.userRole === 'GOALKEEPER'
        ? `경기 종료! 골키퍼 총 선방: ${this.gkSavesCount}회 (최고 연속 ${this.career.stats.bestSaveStreak}회)`
        : '경기가 종료되었습니다! 새 킥오프로 이어서 진행합니다.',
      'banner-setpiece',
      3.4
    );
    this.setupKickoff('HOME');
    this.updateScoreboardHUD();
  }

  /**
   * User-Controlled Goalkeeper Input & Distribution:
   * - Defending: Positioning in box, Directional High/Low Dive (Space/J), Clean Catch/Punch (K), Auto-Angle Align (Hold L), Sweeper Rush (Shift), Command Defense (E)
   * - Owning Ball: Power Drop-Kick (Space/J), Safe Underarm Throw (K), High Long Goal-Kick (L)
   */
  private updateUserGoalkeeperInput(gk: Player, dt: number, slot: 'P1' | 'P2' = 'P1'): void {
    if (!gk || gk.isSentOff || gk.fallenTimer > 0) return;

    const slotState = slot === 'P2' ? this.controls.p2 : this.controls;
    const move = slotState.moveVec;
    let moveWorldX = move.x;
    let moveWorldZ = move.y;
    if (this.cameraMode === 'GK_BEHIND' || this.cameraMode === 'THIRD_PERSON') {
      moveWorldX = -move.y;
      moveWorldZ = move.x;
    }

    // E button: Command defensive line tactics!
    if (slotState.triggerSkillOrTactics) {
      slotState.triggerSkillOrTactics = false;
      this.cycleTacticalStance();
    }

    const ownsBall = this.ball.ownerId === gk.id;
    const isAlignHeld = slot === 'P2' ? this.controls.p2IsGkAlignHeld : this.controls.isGkAlignHeld;

    // 1) GK Movement / Auto-Align / Sweeper Rush
    if (gk.diveTimer <= 0) {
      if (isAlignHeld && !ownsBall) {
        const goalX = -Stadium.HALF_LENGTH + 1.5;
        const ballDistX = Math.max(2, this.ball.position.x - (-Stadium.HALF_LENGTH));
        const advanceX = THREE.MathUtils.clamp(
          goalX + Math.max(0, 14 - ballDistX) * 0.25,
          -Stadium.HALF_LENGTH + 1.2,
          -Stadium.HALF_LENGTH + 6.5
        );
        const targetZ = THREE.MathUtils.clamp(this.ball.position.z * 0.34, -4.6, 4.6);
        const toOpt = new THREE.Vector3(advanceX - gk.position.x, 0, targetZ - gk.position.z);
        gk.velocity.x = THREE.MathUtils.clamp(toOpt.x * 6.5, -10, 10);
        gk.velocity.z = THREE.MathUtils.clamp(toOpt.z * 7.2, -11, 11);
      } else if (move.lengthSq() > 0.02) {
        const gkBaseSpd = (slotState.isSprinting ? 12.8 : 8.2) * gk.speedStat;
        gk.velocity.x = THREE.MathUtils.lerp(gk.velocity.x, moveWorldX * gkBaseSpd, dt * 15);
        gk.velocity.z = THREE.MathUtils.lerp(gk.velocity.z, moveWorldZ * gkBaseSpd, dt * 15);
      } else if (slotState.isSprinting && !ownsBall && this.ball.position.x < -22) {
        const toBall = this.ball.position.clone().sub(gk.position).setY(0);
        if (toBall.length() > 0.8) {
          toBall.normalize();
          gk.velocity.x = toBall.x * 12.2;
          gk.velocity.z = toBall.z * 12.2;
        }
      } else {
        gk.velocity.multiplyScalar(0.7);
      }

      gk.position.x = THREE.MathUtils.clamp(gk.position.x, -Stadium.HALF_LENGTH + 0.65, -28.0);
      gk.position.z = THREE.MathUtils.clamp(gk.position.z, -18.5, 18.5);
      gk.facingAngle = Math.atan2(this.ball.position.x - gk.position.x, this.ball.position.z - gk.position.z);
    }

    // 2) Defending Actions (Dive Save & Clean Catch / Cross Punch)
    if (!ownsBall) {
      if (this.gkHoldBallTimer > 0) {
        this.gkHoldBallTimer = 0;
        this.updateRoleHUD();
      }
      const diveTriggered = slot === 'P2' ? this.controls.p2TriggerGkDive : this.controls.triggerGkDive;
      if (diveTriggered) {
        if (slot === 'P2') this.controls.p2TriggerGkDive = false;
        else this.controls.triggerGkDive = false;

        let diveDirZ = 0;
        let heightLevel = 0.52;

        if (Math.abs(moveWorldZ) > 0.2) {
          diveDirZ = Math.sign(moveWorldZ);
        } else if (this.ball.velocity.x < -4.0) {
          const pred = this.ball.predictGoalPlaneIntersection(gk.position.x);
          const predZ = pred
            ? pred.z
            : this.ball.position.z +
              this.ball.velocity.z * Math.max(0.05, Math.min(1.8, (gk.position.x - this.ball.position.x) / this.ball.velocity.x));
          const diffZ = predZ - gk.position.z;
          diveDirZ = Math.abs(diffZ) > 0.6 ? Math.sign(diffZ) : 0;
        }

        if (Math.abs(move.y) > 0.25) {
          heightLevel = move.y < 0 ? 0.92 : 0.15;
        } else if (this.ball.position.y > 1.8) {
          heightLevel = 0.88;
        }

        if (gk.triggerGKDive(diveDirZ, heightLevel)) {
          this.audio.playKick(0.35);
          this.stadium.spawnParticles(gk.position, 'GRASS', 7);
        }
      }

      const catchTriggered = slot === 'P2' ? this.controls.p2TriggerGkCatch : this.controls.triggerGkCatch;
      if (catchTriggered) {
        if (slot === 'P2') this.controls.p2TriggerGkCatch = false;
        else this.controls.triggerGkCatch = false;

        if (gk.triggerGKCatch()) {
          const horizDist = Math.hypot(gk.position.x - this.ball.position.x, gk.position.z - this.ball.position.z);
          if (this.ball.ownerId === null && horizDist < 2.35 && this.ball.position.y < 3.1) {
            this.ball.ownerId = gk.id;
            this.ball.lastTouchTeam = 'HOME';
            this.ball.velocity.set(0, 0, 0);
            this.ball.isShot = false;
            gk.gkSaveCooldown = 0.45;
            this.gkSavesCount++;
            this.gkSaveStreak++;
            this.gkHoldBallTimer = 6.0;
            this.career.recordSaveStreak(this.gkSaveStreak);
            this.updateRoleHUD();
            this.audio.playKick(0.5);
            this.showBanner(
              `🧤 CLEAN CATCH! (선방 ${this.gkSavesCount}회)`,
              `${gk.starName} 안정적으로 볼을 품에 안았습니다! 6초 내 K/L/Space로 역습을 전개하세요!`,
              'banner-clean',
              1.9
            );
            this.commentary.announce(`골키퍼 ${gk.starName} 공을 안전하게 잡아냅니다! 완벽한 캐칭입니다!`, 'high');
          }
        }
      }

      slotState.triggerShootWithPower = null;
      slotState.triggerPass = false;
      slotState.triggerThrough = false;
      return;
    }

    // 3) GK Distribution & Gentle 6-Second Auto-Kick Timer!
    if (slot === 'P2') {
      this.controls.p2TriggerGkDive = false;
      this.controls.p2TriggerGkCatch = false;
    } else {
      this.controls.triggerGkDive = false;
      this.controls.triggerGkCatch = false;
    }

    if (this.gameMode !== 'GK_SAVE_CHALLENGE') {
      if (this.gkHoldBallTimer <= 0) this.gkHoldBallTimer = 6.0;
      this.gkHoldBallTimer -= dt;
      this.updateRoleHUD();
      if (this.gkHoldBallTimer <= 0) {
        this.gkHoldBallTimer = 0;
        this.updateRoleHUD();
        const autoDir = new THREE.Vector3(1, 0, (Math.random() - 0.5) * 0.45).normalize();
        gk.kickAnimTimer = 0.3;
        this.ball.kick(autoDir, 28.5, 10.5, 0, gk.id, 'HOME', 'LOFTED');
        this.audio.playLoftedPass();
        this.showBanner('⏱️ 골키퍼 6초 경과 — 자동 롱킥 배급!', '파울 없이 전방으로 빠르게 골킥을 전개했습니다.', 'banner-setpiece', 1.5);
        return;
      }
    }

    const aimDir =
      move.lengthSq() > 0.04
        ? new THREE.Vector3(Math.max(0.35, moveWorldX), 0, moveWorldZ).normalize()
        : new THREE.Vector3(1, 0, 0);

    // K: Safe Underarm Throw to nearby defender
    if (slotState.triggerPass) {
      slotState.triggerPass = false;
      this.gkHoldBallTimer = 0;
      this.updateRoleHUD();
      const mate = this.findBestTeammateForPass(gk, aimDir, 'GROUND');
      const passDir = mate
        ? mate.position.clone().sub(gk.position).setY(0).normalize()
        : aimDir;
      const dist = mate ? mate.position.distanceTo(gk.position) : 18;
      gk.kickAnimTimer = 0.24;
      this.ball.kick(passDir, THREE.MathUtils.clamp(16 + dist * 0.35, 17, 25), 0.6, 0, gk.id, 'HOME', 'GROUND');
      this.audio.playKick(0.45);
      this.commentary.announce(`${gk.starName} 가까운 수비수에게 안전하게 공을 굴려줍니다.`, 'low');
      return;
    }

    // L: High Long Goal Kick / Counter-Attack Lob to forward
    if (slotState.triggerThrough) {
      slotState.triggerThrough = false;
      this.gkHoldBallTimer = 0;
      this.updateRoleHUD();
      const mate = this.findBestTeammateForPass(gk, aimDir, 'LOFTED');
      const targetSpot = mate
        ? mate.position.clone().add(new THREE.Vector3(6, 0, 0))
        : new THREE.Vector3(8, 0, aimDir.z * 14);
      const toSpot = targetSpot.sub(gk.position).setY(0);
      const dist = Math.max(18, toSpot.length());
      const dir = toSpot.normalize();
      gk.kickAnimTimer = 0.3;
      this.ball.kick(dir, THREE.MathUtils.clamp(dist * 0.65, 22, 32), 11.2, 0.15, gk.id, 'HOME', 'LOFTED');
      this.audio.playLoftedPass();
      this.commentary.announce(`${gk.starName} 전방 공격수를 향해 정확한 롱 골킥을 띄워줍니다!`, 'normal');
      return;
    }

    // Space/J: Power Drop-Kick boomed past midfield!
    if (slotState.triggerShootWithPower !== null) {
      const power = slotState.triggerShootWithPower;
      slotState.triggerShootWithPower = null;
      this.gkHoldBallTimer = 0;
      this.updateRoleHUD();
      gk.kickAnimTimer = 0.32;
      this.ball.kick(aimDir, 26 + power * 13, 8.8 + power * 4.2, 0, gk.id, 'HOME', 'LOFTED');
      this.stadium.spawnParticles(this.ball.position, 'GRASS', 12);
      this.audio.playKick(0.95);
      this.commentary.announce(`${gk.starName} 하프라인 너머로 강력한 드롭킥을 뿜어냅니다!`, 'normal');
    }
  }

  private updateGkShotTargetIndicator(dt: number): void {
    const showForHumanGk = this.userRole === 'GOALKEEPER' || this.isAsymGkCoop;
    if (
      !showForHumanGk ||
      this.ball.ownerId !== null ||
      this.ball.velocity.x >= -6.5 ||
      this.matchState === 'GOAL_CELEBRATION' ||
      this.matchState === 'REPLAY_PLAYBACK'
    ) {
      this.gkShotTargetMesh.visible = false;
      return;
    }

    const goalLineX = -Stadium.HALF_LENGTH + 0.18;
    const pred = this.ball.predictGoalPlaneIntersection(goalLineX);
    if (!pred || pred.t > 2.35) {
      this.gkShotTargetMesh.visible = false;
      return;
    }

    // When facing a Knuckleball (especially Jabulani 1.65x!), make the ring jitter wildly to reflect real zero-spin turbulence!
    const tNow = performance.now();
    const knuckleJitterZ = pred.isKnuckle
      ? Math.sin(tNow * 0.042) * 0.62 * pred.knuckleFactor
      : 0;
    const knuckleJitterY = pred.isKnuckle
      ? Math.cos(tNow * 0.055) * 0.32 * pred.knuckleFactor
      : 0;

    const dispZ = pred.z + knuckleJitterZ;
    const dispY = THREE.MathUtils.clamp(pred.y + knuckleJitterY, 0.35, Stadium.GOAL_HEIGHT + 0.7);

    if (Math.abs(pred.z) <= Stadium.GOAL_HALF_WIDTH + 1.9 && pred.y <= Stadium.GOAL_HEIGHT + 1.0) {
      this.gkShotTargetMesh.visible = true;
      this.gkShotTargetMesh.position.set(goalLineX, dispY, dispZ);
      const pulse = 1 + Math.sin(tNow * (pred.isKnuckle ? 0.032 : 0.016)) * 0.16;
      this.gkShotTargetMesh.scale.set(pulse, pulse, pulse);
      const mat = this.gkShotTargetMesh.material as THREE.MeshBasicMaterial;
      const isOnTarget = Math.abs(pred.z) < Stadium.GOAL_HALF_WIDTH && pred.y < Stadium.GOAL_HEIGHT;
      mat.color.setHex(pred.isKnuckle ? 0xffab00 : isOnTarget ? 0xff4081 : 0x38bdf8);
      mat.opacity = isOnTarget ? 0.92 : 0.48;
    } else {
      this.gkShotTargetMesh.visible = false;
    }
    void dt;
  }

  /**
   * User-Controlled Referee Mode Open Play Loop:
   * - Free 360° Referee locomotion & positioning score
   * - Ball-collision Drop-Ball event
   * - Pending incident countdown & UI update
   * - Periodic realistic Penalty-Box Simulation (Diving) events
   * - Direct Whistle / Yellow / Red / VAR / Advantage inputs
   */
  private updateUserRefereeOpenPlay(dt: number): void {
    this.referee.updateUserControl(
      dt,
      this.controls.moveVec,
      this.controls.isSprinting,
      this.ball.position,
      this.cameraMode
    );

    // 1) Positioning Sightline Score & Ball-Bump Drop-Ball Check
    if (this.refBallBumpCooldown > 0) this.refBallBumpCooldown = Math.max(0, this.refBallBumpCooldown - dt);
    const refBallDist = this.referee.currentDistanceToBall;
    this.refDistSum += refBallDist * dt;
    this.refDistSamples += dt;

    if (refBallDist < 1.25 && this.ball.ownerId === null && this.ball.velocity.length() > 4 && this.refBallBumpCooldown <= 0) {
      this.refBallBumpCooldown = 3.5;
      this.ball.velocity.multiplyScalar(-0.45);
      this.ball.velocity.y = 2.2;
      this.audio.playWhistle('short');
      this.referee.triggerWhistleVisual();
      this.adjustRefRating(-0.15, false, '패스 동선 방해 (주심 몸 맞고 드롭볼)');
      this.showBanner(
        '💥 심판 몸에 공이 맞았습니다! (DROP BALL)',
        '공의 패스 경로에서 살짝 비켜서서 시야를 확보하세요! (평점 -0.15)',
        'banner-yellow',
        2.1
      );
      this.commentary.announce('앗! 공이 주심의 몸에 맞고 굴절되었습니다! 위치 선정에 주의가 필요합니다.', 'normal');
    } else if (refBallDist >= 6.0 && refBallDist <= 17.5) {
      this.refPositionScoreAccum += dt;
      if (this.refPositionScoreAccum >= 12.0) {
        this.refPositionScoreAccum = 0;
        this.refRating = Math.min(10.0, Number((this.refRating + 0.1).toFixed(2)));
        this.updateRoleHUD();
      }
    }

    // 2) Periodic Penalty-Box Simulation (Hollywood Dive) Event!
    if (!this.pendingRefIncident && this.matchState === 'PLAYING') {
      this.refSimulationCooldown -= dt;
      if (this.refSimulationCooldown <= 0) {
        this.triggerSimulationIncidentIfEligible();
      }
    }

    // 3) Pending Incident Countdown
    if (this.pendingRefIncident) {
      this.pendingRefIncident.timeRemaining -= dt;
      this.updateRefDecisionPanelUI();
      if (this.pendingRefIncident.timeRemaining <= 0) {
        this.handleRefereeDecision('ADVANTAGE');
        return;
      }
    }

    // 4) Direct Referee Action Inputs (5-button pad & keyboard)
    if (this.controls.triggerRefWhistle) {
      this.controls.triggerRefWhistle = false;
      if (this.pendingRefIncident) {
        this.handleRefereeDecision('FOUL_NONE');
      } else if (this.refStoppageActive) {
        this.executePeriodEnd(true);
      } else {
        this.triggerFreeWillRefereeCall('FOUL_NONE');
      }
    } else if (this.controls.triggerRefYellow) {
      this.controls.triggerRefYellow = false;
      if (this.pendingRefIncident) {
        this.handleRefereeDecision('YELLOW');
      } else {
        this.triggerFreeWillRefereeCall('YELLOW');
      }
    } else if (this.controls.triggerRefRed) {
      this.controls.triggerRefRed = false;
      if (this.pendingRefIncident) {
        this.handleRefereeDecision('RED');
      } else {
        this.triggerFreeWillRefereeCall('RED');
      }
    } else if (this.controls.triggerRefSpecial) {
      this.controls.triggerRefSpecial = false;
      if (this.pendingRefIncident) {
        this.handleRefereeDecision('VAR');
      } else {
        this.referee.triggerAdvantageVisual();
        this.showBanner('🙌 PLAY ON! (경기 속행)', '주심이 양팔을 뻗어 경기 속행을 지시합니다!', 'banner-clean', 1.4);
      }
    }
  }

  private triggerPlayersProtest(aggrievedTeam: 'HOME' | 'AWAY'): void {
    const pool = (aggrievedTeam === 'HOME' ? this.homePlayers : this.awayPlayers)
      .filter((p) => !p.isSentOff && p.role !== 'GK' && p.fallenTimer <= 0)
      .sort((a, b) => a.position.distanceTo(this.referee.position) - b.position.distanceTo(this.referee.position))
      .slice(0, 2);
    for (const p of pool) {
      p.triggerProtest(this.referee.position, 3.2);
    }
  }

  private triggerSimulationIncidentIfEligible(): void {
    const owner = this.players.find((p) => p.id === this.ball.ownerId);
    if (!owner || owner.role === 'GK' || owner.isSentOff) return;

    const attackDir = owner.team === 'HOME' ? 1 : -1;
    const inAttackBox =
      owner.position.x * attackDir > Stadium.HALF_LENGTH - Stadium.PENALTY_BOX_DEPTH - 2.0 &&
      Math.abs(owner.position.z) < Stadium.PENALTY_BOX_HALF_WIDTH;

    if (!inAttackBox) return;

    const opponents = owner.team === 'HOME' ? this.awayPlayers : this.homePlayers;
    const nearDef = opponents.find(
      (d) => !d.isSentOff && d.role !== 'GK' && d.position.distanceTo(owner.position) < 4.8
    );
    if (!nearDef) return;

    // Attacker dramatically dives without real contact!
    this.refSimulationCooldown = 22.0 + Math.random() * 12.0;
    owner.triggerFallDown(2.6);
    this.ball.ownerId = null;

    this.createPendingRefIncident({
      kind: 'SIMULATION',
      offenderId: nearDef.id,
      offenderTeam: nearDef.team,
      victimId: owner.id,
      position: owner.position.clone(),
      isPenaltyBox: true,
      recommendedCard: 'NONE',
      advantageRecommended: false,
      summaryKo: `⚠️ 박스 안 충돌 의심! ${owner.teamConfig.flag} ${owner.starName} 선수가 쓰러졌습니다! (PK vs 시뮬레이션?)`,
      varClueKo: `📺 VAR 판독 결과: 수비수 ${nearDef.starName}와 접촉 없음! ${owner.starName}의 명백한 헐리우드 액션(시뮬레이션)!`,
      maxTime: 5.0
    });
  }

  private createPendingRefIncident(
    cfg: Omit<PendingRefIncident, 'id' | 'timeRemaining' | 'varReviewed'>
  ): void {
    this.refIncidentSeq++;
    this.pendingRefIncident = {
      ...cfg,
      id: this.refIncidentSeq,
      timeRemaining: cfg.maxTime,
      varReviewed: false
    };
    this.showRefDecisionPanel();
    this.commentary.announce(cfg.summaryKo, 'high');
  }

  private triggerFreeWillRefereeCall(call: 'FOUL_NONE' | 'YELLOW' | 'RED'): void {
    // Check first if a player is actively protesting at the Referee -> Book for Dissent (항의 경고 🟨)!
    const protester = this.players.find((p) => !p.isSentOff && p.protestTimer > 0);
    if (protester && call === 'YELLOW') {
      protester.protestTimer = 0;
      this.audio.playWhistle('foul');
      this.referee.triggerWhistleVisual();
      this.adjustRefRating(0.25, true, `${protester.starName} 심판 판정 과격 항의(Dissent) 경고 제재`);
      const cardType: CardType = protester.yellowCards >= 1 ? 'SECOND_YELLOW_RED' : 'YELLOW';
      this.activeFoul = {
        offenderId: protester.id,
        offenderTeam: protester.team,
        victimId: protester.id,
        foulPosition: protester.position.clone(),
        isPenaltyBox: false,
        cardType,
        reasonKo: '💢 주심 판정에 대한 과도한 항의(Dissent) 경고! (+0.25 권위 유지!)',
        severity: 0.6
      };
      this.finalizeFoulAndShowCard(this.activeFoul);
      return;
    }

    const candidates = this.players.filter((p) => !p.isSentOff && p.role !== 'GK');
    if (candidates.length === 0) return;
    candidates.sort(
      (a, b) => a.position.distanceTo(this.referee.position) - b.position.distanceTo(this.referee.position)
    );
    const target = candidates[0];
    const oppTeam = target.team === 'HOME' ? this.awayPlayers : this.homePlayers;
    const nearestOpp = oppTeam.find((o) => !o.isSentOff) || target;

    this.audio.playWhistle('foul');
    this.audio.playCrowdBoo();
    this.referee.triggerWhistleVisual();
    this.triggerPlayersProtest(target.team);

    if (call === 'FOUL_NONE') {
      this.adjustRefRating(-0.25, false, `반칙 없는 상황에서 직권 휘슬 중단`);
      this.showBanner(
        '📢 주심 직권 휘슬! (관중 야유!)',
        `명백한 반칙 없이 경기를 중단했습니다! 선수들이 달려와 항의합니다! (평점 -0.25)`,
        'banner-yellow',
        2.3
      );
      this.enterFreeKickSetup(target.team === 'HOME' ? 'AWAY' : 'HOME', this.ball.position.clone());
      return;
    }

    const cardType: CardType =
      call === 'RED'
        ? 'DIRECT_RED'
        : target.yellowCards >= 1
        ? 'SECOND_YELLOW_RED'
        : 'YELLOW';

    this.adjustRefRating(
      call === 'RED' ? -0.75 : -0.45,
      false,
      `${target.starName} 대상 무리한 직권 ${call === 'RED' ? '레드카드' : '옐로카드'}`
    );
    this.showBanner(
      call === 'RED' ? '🟥 주심 직권 다이렉트 레드카드! (오심 야유!)' : '🟨 주심 직권 옐로카드! (항의 폭주!)',
      `${target.teamConfig.flag} ${target.nameLabel} 동료들이 주심에게 달려와 거세게 항의합니다!`,
      call === 'RED' ? 'banner-red' : 'banner-yellow',
      2.6
    );
    this.commentary.announce(
      `어?! 주심이 갑자기 ${target.starName} 선수에게 카드를 꺼내듭니다! 관중석 전체에서 거센 야유가 쏟아집니다!`,
      'high'
    );

    const defSideX = target.team === 'HOME' ? -1 : 1;
    const inBox =
      target.position.x * defSideX > Stadium.HALF_LENGTH - Stadium.PENALTY_BOX_DEPTH &&
      Math.abs(target.position.z) < Stadium.PENALTY_BOX_HALF_WIDTH;

    this.activeFoul = {
      offenderId: target.id,
      offenderTeam: target.team,
      victimId: nearestOpp.id,
      foulPosition: target.position.clone(),
      isPenaltyBox: inBox,
      cardType,
      reasonKo: '주심 직권 카드 선언 (항의 선수에게 K를 누르면 항의 경고 가능!)',
      severity: call === 'RED' ? 1.0 : 0.6
    };
    this.finalizeFoulAndShowCard(this.activeFoul);
  }

  public handleRefereeDecision(
    action: 'ADVANTAGE' | 'FOUL_NONE' | 'YELLOW' | 'RED' | 'SIMULATION' | 'VAR' | 'RESUME'
  ): void {
    const inc = this.pendingRefIncident;

    // 1) Enter VAR Slow-Motion Review!
    if (action === 'VAR') {
      if (!inc) return;
      if (this.matchState === 'REF_VAR_DECISION') return;
      this.refVarSnapshot = {
        ballPos: this.ball.position.clone(),
        ballVel: this.ball.velocity.clone(),
        ownerId: this.ball.ownerId,
        players: this.players.map((p) => ({
          id: p.id,
          pos: p.position.clone(),
          facing: p.facingAngle
        }))
      };
      inc.varReviewed = true;
      this.matchState = 'REF_VAR_DECISION';
      this.audio.playWhistle('double');
      this.referee.triggerWhistleVisual();
      this.replay.startVarPlayback();
      this.showRefDecisionPanel();
      this.commentary.announce('주심이 직접 VAR 온필드 모니터로 달려갑니다! 슬로우 모션으로 재확인합니다!', 'high');
      return;
    }

    // If we were in VAR replay, restore live positions before executing final ruling
    if (this.matchState === 'REF_VAR_DECISION') {
      this.restoreRefVarSnapshot();
      this.matchState = 'PLAYING';
    }

    if (!inc) {
      this.hideRefDecisionPanel();
      return;
    }

    this.pendingRefIncident = null;
    this.hideRefDecisionPanel();

    const offender = this.players.find((p) => p.id === inc.offenderId);
    const victim = this.players.find((p) => p.id === inc.victimId);

    // 2) ADVANTAGE / RESUME (No Foul)
    if (action === 'ADVANTAGE' || action === 'RESUME') {
      this.referee.triggerAdvantageVisual();
      if (inc.kind === 'SIMULATION') {
        this.adjustRefRating(0.35, true, `${victim?.starName || ''} 시뮬레이션에 속지 않고 속행`);
        this.showBanner(
          '🙌 노파울! 경기 속행 (정심 +0.35)',
          '헐리우드 액션에 속지 않고 경기를 자연스럽게 이어갔습니다!',
          'banner-clean',
          2.2
        );
      } else if (inc.kind === 'HANDBALL') {
        if (inc.recommendedCard === 'NONE' && inc.advantageRecommended) {
          this.adjustRefRating(0.5, true, '몸에 붙은 자연스러운 팔(노핸드볼) 정확 판독');
          this.showBanner('🙌 노핸드볼! (정심 +0.50)', '팔이 몸에 밀착된 자연스러운 동작으로 정확히 판독했습니다!', 'banner-clean', 2.2);
        } else {
          this.audio.playCrowdBoo();
          this.triggerPlayersProtest(inc.offenderTeam === 'HOME' ? 'AWAY' : 'HOME');
          this.adjustRefRating(-0.45, false, '명백한 핸드볼 반칙 미선언 오심');
          this.showBanner('⚠️ 핸드볼 미선언 오심! (-0.45)', '공격 팀 선수들이 팔을 가리키며 거세게 항의합니다!', 'banner-yellow', 2.2);
        }
      } else if (inc.kind === 'OFFSIDE') {
        this.audio.playCrowdBoo();
        this.triggerPlayersProtest(inc.offenderTeam === 'HOME' ? 'AWAY' : 'HOME');
        this.adjustRefRating(-0.4, false, '부심 오프사이드 깃발 무시 오심');
        this.showBanner(
          '⚠️ 오프사이드 무시! (오심 -0.4)',
          '부심의 오프사이드 깃발을 기각했습니다. 수비 팀이 강하게 항의합니다!',
          'banner-yellow',
          2.2
        );
      } else if (inc.advantageRecommended || inc.recommendedCard === 'NONE') {
        this.adjustRefRating(0.45, true, '공격 찬스 살리는 명판정 어드밴티지');
        this.showBanner(
          '🙌 명판정 어드밴티지! (+0.45)',
          '공격 흐름을 끊지 않는 노련한 월드컵 주심의 경기 운영!',
          'banner-clean',
          2.2
        );
        this.commentary.announce('와, 훌륭한 어드밴티지 선언입니다! 공격 흐름이 살아납니다!', 'normal');
      } else {
        this.audio.playCrowdBoo();
        this.triggerPlayersProtest(inc.offenderTeam === 'HOME' ? 'AWAY' : 'HOME');
        this.adjustRefRating(-0.35, false, `거친 태클 반칙 미선언 (권장: ${inc.recommendedCard})`);
        this.showBanner(
          '⚠️ 위험한 반칙을 흘려보냈습니다! (-0.35)',
          `카드급 반칙이었으나 휘슬을 불지 않았습니다. (권장: ${inc.recommendedCard})`,
          'banner-yellow',
          2.2
        );
      }
      return;
    }

    // 3) SIMULATION CALL (Yellow Card to the Diver!)
    if (action === 'SIMULATION') {
      this.audio.playWhistle('foul');
      this.referee.triggerWhistleVisual();
      if (inc.kind === 'SIMULATION' && victim) {
        this.adjustRefRating(0.65, true, `${victim.starName} 박스 내 헐리우드 액션 완벽 간파`);
        const cardType: CardType = victim.yellowCards >= 1 ? 'SECOND_YELLOW_RED' : 'YELLOW';
        this.activeFoul = {
          offenderId: victim.id,
          offenderTeam: victim.team,
          victimId: inc.offenderId,
          foulPosition: inc.position.clone(),
          isPenaltyBox: false,
          cardType,
          reasonKo: '🎭 페널티 박스 내 시뮬레이션(헐리우드 액션) 완벽 간파! (+0.65 명판정!)',
          severity: 0.7
        };
        this.finalizeFoulAndShowCard(this.activeFoul);
      } else {
        this.audio.playCrowdBoo();
        if (victim) this.triggerPlayersProtest(victim.team);
        this.adjustRefRating(-0.55, false, '실제 접촉 반칙을 시뮬레이션으로 오심');
        this.showBanner(
          '⚠️ 시뮬레이션 오심! (-0.55)',
          '실제 접촉이 있었던 반칙을 시뮬레이션으로 판정했습니다! 관중 야유!',
          'banner-red',
          2.4
        );
      }
      return;
    }

    // 4) OFFSIDE CONFIRMED
    if (inc.kind === 'OFFSIDE') {
      this.audio.playWhistle('foul');
      this.referee.triggerWhistleVisual();
      const line = inc.offenderTeam === 'HOME' ? this.northLinesman : this.southLinesman;
      line.raiseFlag('OFFSIDE!', 3.0);
      if (inc.offsideLineX !== undefined) {
        this.stadium.showOffsideLaser(inc.offsideLineX, 3.0);
      }
      this.adjustRefRating(0.4, true, `${offender?.starName || ''} 오프사이드 부심 협업 확정`);
      this.showBanner(
        '🚩 오프사이드 확정! (정심 +0.4)',
        `부심과 완벽한 호흡으로 오프사이드를 선언했습니다!`,
        'banner-clean',
        2.3
      );
      this.enterFreeKickSetup(inc.offenderTeam === 'HOME' ? 'AWAY' : 'HOME', inc.position.clone());
      return;
    }

    // 5) FOUL / HANDBALL / YELLOW / RED CALL
    this.audio.playWhistle('foul');
    this.referee.triggerWhistleVisual();

    if (inc.kind === 'SIMULATION') {
      this.audio.playCrowdBoo();
      this.triggerPlayersProtest(inc.offenderTeam);
      this.adjustRefRating(-0.65, false, `${victim?.starName || ''} 시뮬레이션에 속아 PK 오심`);
      const chosenCard: CardType =
        action === 'RED'
          ? 'DIRECT_RED'
          : action === 'YELLOW'
          ? offender && offender.yellowCards >= 1
            ? 'SECOND_YELLOW_RED'
            : 'YELLOW'
          : 'NONE';
      this.activeFoul = {
        offenderId: inc.offenderId,
        offenderTeam: inc.offenderTeam,
        victimId: inc.victimId,
        foulPosition: inc.position.clone(),
        isPenaltyBox: inc.isPenaltyBox,
        cardType: chosenCard,
        reasonKo: '⚠️ 헐리우드 액션에 속아 파울/PK 선언! (오심 -0.65 • 선수단 항의!)',
        severity: 0.7
      };
      this.finalizeFoulAndShowCard(this.activeFoul);
      return;
    }

    if (inc.kind === 'HANDBALL' && inc.advantageRecommended) {
      // Natural arm tucked into body, calling handball PK here is harsh!
      this.audio.playCrowdBoo();
      this.triggerPlayersProtest(inc.offenderTeam);
      this.adjustRefRating(-0.5, false, '몸에 붙은 자연스러운 팔에 핸드볼 오심');
    }

    let chosenCard: CardType = 'NONE';
    if (action === 'YELLOW') {
      chosenCard = offender && offender.yellowCards >= 1 ? 'SECOND_YELLOW_RED' : 'YELLOW';
    } else if (action === 'RED') {
      chosenCard = 'DIRECT_RED';
    }

    if (!(inc.kind === 'HANDBALL' && inc.advantageRecommended)) {
      const exactMatch =
        chosenCard === inc.recommendedCard ||
        (chosenCard === 'SECOND_YELLOW_RED' && inc.recommendedCard === 'SECOND_YELLOW_RED');
      const closeMatch =
        (chosenCard === 'YELLOW' && inc.recommendedCard === 'NONE') ||
        (chosenCard === 'NONE' && inc.recommendedCard === 'YELLOW') ||
        (chosenCard === 'YELLOW' && inc.recommendedCard === 'DIRECT_RED');

      if (exactMatch) {
        this.adjustRefRating(
          inc.varReviewed ? 0.55 : 0.45,
          true,
          `${offender?.starName || ''} ${inc.kind === 'HANDBALL' ? '핸드볼' : '반칙'} 정확 판정 (${chosenCard})`
        );
      } else if (closeMatch) {
        this.adjustRefRating(0.15, true, `${offender?.starName || ''} 반칙 판정 (${chosenCard})`);
      } else {
        this.audio.playCrowdBoo();
        this.triggerPlayersProtest(inc.offenderTeam);
        this.adjustRefRating(-0.45, false, `과도/미흡한 카드 판정 (선택:${chosenCard} / 권장:${inc.recommendedCard})`);
      }
    }

    this.activeFoul = {
      offenderId: inc.offenderId,
      offenderTeam: inc.offenderTeam,
      victimId: inc.victimId,
      foulPosition: inc.position.clone(),
      isPenaltyBox: inc.isPenaltyBox,
      cardType: chosenCard,
      reasonKo: inc.summaryKo,
      severity: chosenCard === 'DIRECT_RED' ? 0.95 : 0.7
    };
    this.finalizeFoulAndShowCard(this.activeFoul);
  }

  public cycleVarCameraAngle(): VarCameraAngle {
    const order: VarCameraAngle[] = ['SIDE', 'GOAL_LINE', 'OVERHEAD'];
    this.varCameraAngle = order[(order.indexOf(this.varCameraAngle) + 1) % order.length];
    this.updateRefDecisionPanelUI();
    return this.varCameraAngle;
  }

  private adjustRefRating(delta: number, isCorrect: boolean, logDescription?: string): void {
    this.refRating = THREE.MathUtils.clamp(Number((this.refRating + delta).toFixed(2)), 1.0, 10.0);
    if (isCorrect) this.refCorrectCalls++;
    else this.refWrongCalls++;
    if (logDescription) {
      const mins = Math.min(90, Math.floor((this.matchClockSec / Math.max(1, this.halfDurationSec * 2)) * 90));
      const minuteLabel = this.refStoppageActive ? `${mins}+'` : `${mins}'`;
      this.refCallHistory.push({
        minuteLabel,
        description: logDescription,
        isCorrect,
        ratingDelta: delta
      });
    }
    this.updateRoleHUD();
  }

  private restoreRefVarSnapshot(): void {
    if (!this.refVarSnapshot) return;
    this.ball.position.copy(this.refVarSnapshot.ballPos);
    this.ball.velocity.copy(this.refVarSnapshot.ballVel);
    this.ball.ownerId = this.refVarSnapshot.ownerId;
    this.ball.syncMesh();
    for (const ps of this.refVarSnapshot.players) {
      const p = this.players.find((pl) => pl.id === ps.id);
      if (!p) continue;
      p.position.copy(ps.pos);
      p.facingAngle = ps.facing;
      p.group.position.copy(p.position);
      p.bodyGroup.rotation.set(0, p.facingAngle, 0);
      p.bodyGroup.position.y = 0;
    }
    this.refVarSnapshot = null;
  }

  private showRefDecisionPanel(): void {
    const panel = document.getElementById('referee-decision-panel');
    if (!panel || !this.pendingRefIncident) return;
    panel.classList.remove('hidden');
    this.updateRefDecisionPanelUI();
  }

  private updateRefDecisionPanelUI(): void {
    const panel = document.getElementById('referee-decision-panel');
    const inc = this.pendingRefIncident;
    if (!panel || !inc) return;

    const isVarMode = this.matchState === 'REF_VAR_DECISION';
    panel.classList.toggle('var-mode', isVarMode);

    const badge = document.getElementById('ref-dec-badge');
    const timer = document.getElementById('ref-dec-timer');
    const barFill = document.getElementById('ref-dec-bar-fill');
    const summary = document.getElementById('ref-dec-summary');
    const varClue = document.getElementById('ref-dec-var-clue');
    const btnVar = document.getElementById('btn-ref-var');
    const btnVarAngle = document.getElementById('btn-ref-var-angle');
    const btnAdv = document.getElementById('btn-ref-advantage');
    const btnResume = document.getElementById('btn-ref-resume');
    const btnSim = document.getElementById('btn-ref-sim');
    const btnFoul = document.getElementById('btn-ref-foul');

    if (badge) {
      badge.textContent = isVarMode
        ? '📺 VAR 온필드 리뷰 (0.4x 슬로우모션 멀티앵글 판독 중)'
        : inc.kind === 'OFFSIDE'
        ? '🚩 부심 오프사이드 깃발 — 주심 최종 판정'
        : inc.kind === 'HANDBALL'
        ? '✋ 핸드볼 의심 발생! VAR 또는 즉시 판정'
        : inc.isPenaltyBox
        ? '🚨 페널티 박스 사건 발생! 주심 판정 타임'
        : '👨‍⚖️ 파울 의심 발생! 주심 판정 타임';
    }
    if (timer) {
      timer.textContent = isVarMode ? 'VAR' : `${Math.max(0, inc.timeRemaining).toFixed(1)}s`;
    }
    if (barFill) {
      const pct = isVarMode ? 100 : Math.max(0, (inc.timeRemaining / inc.maxTime) * 100);
      barFill.style.width = `${pct.toFixed(1)}%`;
    }
    if (summary) summary.textContent = inc.summaryKo;

    if (varClue) {
      if (isVarMode || inc.varReviewed) {
        varClue.textContent = inc.varClueKo;
        varClue.classList.remove('hidden');
      } else {
        varClue.classList.add('hidden');
      }
    }

    btnVar?.classList.toggle('hidden', isVarMode);
    btnVarAngle?.classList.toggle('hidden', !isVarMode);
    if (btnVarAngle) {
      const angleLabel: Record<VarCameraAngle, string> = {
        SIDE: '🎥 VAR 앵글: 측면',
        GOAL_LINE: '🎥 VAR 앵글: 골라인',
        OVERHEAD: '🎥 VAR 앵글: 상공드론'
      };
      btnVarAngle.textContent = angleLabel[this.varCameraAngle];
    }
    btnAdv?.classList.toggle('hidden', isVarMode);
    btnResume?.classList.toggle('hidden', !isVarMode);
    btnSim?.classList.toggle('hidden', inc.kind === 'OFFSIDE' || inc.kind === 'HANDBALL');
    if (btnFoul) {
      btnFoul.textContent =
        inc.kind === 'OFFSIDE'
          ? '🚩 오프사이드 확정'
          : inc.kind === 'HANDBALL'
          ? '✋ 핸드볼 선언'
          : '📢 파울(주의)';
    }
  }

  private hideRefDecisionPanel(): void {
    document.getElementById('referee-decision-panel')?.classList.add('hidden');
  }

  private updateRefIncidentBeacon(dt: number): void {
    if (this.userRole !== 'REFEREE' || !this.pendingRefIncident) {
      this.refIncidentBeacon.visible = false;
      return;
    }
    this.refIncidentBeacon.visible = true;
    this.refIncidentBeacon.position.set(
      this.pendingRefIncident.position.x,
      0.06,
      this.pendingRefIncident.position.z
    );
    const pulse = 1 + Math.sin(performance.now() * 0.012) * 0.18;
    this.refIncidentBeacon.scale.set(pulse, pulse, pulse);
    void dt;
  }

  private showRefereeMatchReport(): void {
    const grade =
      this.refRating >= 9.0
        ? 'S (월드컵 결승 주심급!)'
        : this.refRating >= 8.0
        ? 'A (FIFA 엘리트 주심)'
        : this.refRating >= 6.5
        ? 'B (안정적인 경기 운영)'
        : 'C (판정 논란 / 야유 폭주!)';
    const avgDist = this.refDistSamples > 0 ? (this.refDistSum / this.refDistSamples).toFixed(1) : '11.5';

    const modal = document.getElementById('ref-report-modal');
    const gradeEl = document.getElementById('ref-report-grade');
    const sumEl = document.getElementById('ref-report-summary');
    const listEl = document.getElementById('ref-report-list');

    if (gradeEl) gradeEl.textContent = `👨‍⚖️ 주심 평가 등급: ${grade}`;
    if (sumEl) {
      sumEl.textContent = `최종 평점 ${this.refRating.toFixed(1)} / 10.0 • 정심 ${this.refCorrectCalls}회 / 오심 ${this.refWrongCalls}회 • 평균 볼 거리 ${avgDist}m`;
    }
    if (listEl) {
      if (this.refCallHistory.length === 0) {
        listEl.innerHTML = `<div class="ref-log-item"><span class="ref-log-desc">특별한 반칙 없이 무난하게 경기가 마무리되었습니다.</span></div>`;
      } else {
        listEl.innerHTML = this.refCallHistory
          .map(
            (item) => `
          <div class="ref-log-item ${item.isCorrect ? '' : 'log-wrong'}">
            <span class="ref-log-time">${item.minuteLabel}</span>
            <span class="ref-log-desc">${item.isCorrect ? '✅' : '❌'} ${item.description}</span>
            <span class="ref-log-delta">${item.ratingDelta >= 0 ? '+' : ''}${item.ratingDelta.toFixed(2)}</span>
          </div>`
          )
          .join('');
      }
    }
    if (modal) {
      this.isPaused = true;
      modal.classList.remove('hidden');
    }

    this.commentary.announce(
      `경기가 종료되었습니다! 오늘 주심 평점은 10점 만점에 ${this.refRating.toFixed(1)}점입니다!`,
      'high'
    );
  }

  private updateControlledSlotInput(
    slot: 'P1' | 'P2',
    p: Player,
    input: PlayerInputState,
    dt: number
  ): void {
    if (!p || p.isSentOff || p.fallenTimer > 0) return;

    const move = input.moveVec;
    const speedMult = p.getEffectiveSpeedMultiplier(input.isSprinting);
    const baseSpeed = (input.isSprinting ? 14.8 : 8.8) * speedMult;

    let moveWorldX = move.x;
    let moveWorldZ = move.y;
    if (this.cameraMode === 'THIRD_PERSON') {
      moveWorldX = -move.y;
      moveWorldZ = move.x;
    }

    const isHome = p.team === 'HOME';
    const fwdSign = isHome ? 1 : -1;
    const attackGoalX = isHome ? Stadium.HALF_LENGTH : -Stadium.HALF_LENGTH;
    const opponents = isHome ? this.awayPlayers : this.homePlayers;

    // Handle Skill Move (Marseille 360° Spin) or Tactical Stance Switch (#btn-skill / KeyE)
    if (input.triggerSkillOrTactics) {
      input.triggerSkillOrTactics = false;
      const owner = this.players.find((pl) => pl.id === this.ball.ownerId);
      if (owner && owner.team !== p.team) {
        if (isHome) this.cycleTacticalStance();
      } else if (p.triggerSkillMove()) {
        this.audio.playKick(0.35);
        this.commentary.announce(`${p.starName} 화려한 마르세유 턴 개인기로 수비를 벗겨냅니다!`, 'low');
        for (const opp of opponents) {
          if (!opp.isSentOff && opp.position.distanceTo(p.position) < 2.5) {
            opp.triggerFallDown(0.95);
          }
        }
      }
    }

    if (p.slideTimer <= 0) {
      if (move.lengthSq() > 0.02) {
        const lerpFactor = input.isSprinting ? dt * 18 : dt * 12;
        p.velocity.x = THREE.MathUtils.lerp(p.velocity.x, moveWorldX * baseSpeed, lerpFactor);
        p.velocity.z = THREE.MathUtils.lerp(p.velocity.z, moveWorldZ * baseSpeed, lerpFactor);
      } else if (input.isPressingDefense && this.ball.ownerId !== p.id) {
        const toBall = this.ball.position.clone().sub(p.position);
        toBall.y = 0;
        if (toBall.length() > 0.8) {
          toBall.normalize();
          p.velocity.x = toBall.x * 9.6;
          p.velocity.z = toBall.z * 9.6;
        }
      } else {
        p.velocity.multiplyScalar(0.72);
      }
    }

    if (input.triggerSlideTackle) {
      input.triggerSlideTackle = false;
      const tackleDir =
        move.lengthSq() > 0.05
          ? new THREE.Vector3(moveWorldX, 0, moveWorldZ).normalize()
          : this.ball.position.clone().sub(p.position).setY(0).normalize();
      if (p.triggerSlideTackle(tackleDir)) {
        this.stadium.spawnParticles(p.position, 'GRASS', 10);
      }
    }

    // Decay early-buffered Aerial Header shot input
    if (slot === 'P1' && this.p1BufferedShootTimer > 0) {
      this.p1BufferedShootTimer = Math.max(0, this.p1BufferedShootTimer - dt);
      if (this.p1BufferedShootTimer <= 0) this.p1BufferedShootPower = null;
    }
    if (slot === 'P2' && this.p2BufferedShootTimer > 0) {
      this.p2BufferedShootTimer = Math.max(0, this.p2BufferedShootTimer - dt);
      if (this.p2BufferedShootTimer <= 0) this.p2BufferedShootPower = null;
    }

    const horizDistToBall = Math.hypot(
      p.position.x - this.ball.position.x,
      p.position.z - this.ball.position.z
    );
    const isBallAirborne =
      this.ball.ownerId === null &&
      (this.ball.position.y >= 1.12 || this.ball.velocity.y > 3.2 || this.ball.hasAerialDropTarget);
    const notJustSelfKicked = !(p.id === this.ball.lastKickerId && this.ball.flightElapsed < 0.34);

    // 0) AERIAL HEADER SYSTEM (높이 뜬 공을 슛할 때 점프 헤딩 / 다이빙 헤딩!)
    const canHeaderNow =
      this.ball.ownerId === null &&
      notJustSelfKicked &&
      this.ball.position.y >= 1.12 &&
      this.ball.position.y <= 3.78 &&
      horizDistToBall < 2.95;

    // Buffer early shoot release while a high ball is in the air approaching the player
    if (isBallAirborne && !canHeaderNow && input.triggerShootWithPower !== null) {
      if (slot === 'P1') {
        this.p1BufferedShootPower = input.triggerShootWithPower;
        this.p1BufferedShootTimer = 0.68;
      } else {
        this.p2BufferedShootPower = input.triggerShootWithPower;
        this.p2BufferedShootTimer = 0.68;
      }
      input.triggerShootWithPower = null;
    }

    if (canHeaderNow) {
      let headerPower: number | null = input.triggerShootWithPower;
      if (headerPower === null) {
        headerPower = slot === 'P1' ? this.p1BufferedShootPower : this.p2BufferedShootPower;
      }
      // Also auto-trigger right in the sweet spot if the player is actively holding Shoot!
      if (
        headerPower === null &&
        input.isChargingShot &&
        input.shotPower >= 0.28 &&
        horizDistToBall < 2.45 &&
        this.ball.position.y <= 3.55
      ) {
        headerPower = Math.max(0.55, input.shotPower);
        input.isChargingShot = false;
        input.shotPower = 0;
      }

      if (headerPower !== null) {
        input.triggerShootWithPower = null;
        if (slot === 'P1') {
          this.p1BufferedShootPower = null;
          this.p1BufferedShootTimer = 0;
        } else {
          this.p2BufferedShootPower = null;
          this.p2BufferedShootTimer = 0;
        }

        // Check offside before completing the header if flagged
        if (p.id === this.pendingOffsideReceiverId) {
          this.pendingOffsideReceiverId = null;
          const offLinesman = isHome ? this.northLinesman : this.southLinesman;
          const fkTeam: 'HOME' | 'AWAY' = isHome ? 'AWAY' : 'HOME';
          this.audio.playWhistle('foul');
          offLinesman.raiseFlag('OFFSIDE!', 3.0);
          this.stadium.showOffsideLaser(this.pendingOffsideLineX, 3.0);
          this.showBanner('🚩 OFFSIDE! (오프사이드 반칙)', `${p.nameLabel} 최종 수비수보다 앞서 있었습니다!`, 'banner-yellow', 2.4);
          this.commentary.announce(`아, 헤딩 직전 선심의 깃발이 올라갑니다! 오프사이드입니다!`, 'high');
          this.enterFreeKickSetup(fkTeam, p.position.clone());
          return;
        }

        const aimZ = THREE.MathUtils.clamp(
          moveWorldZ * 4.8,
          -Stadium.GOAL_HALF_WIDTH + 0.65,
          Stadium.GOAL_HALF_WIDTH - 0.65
        );
        const goalVec = new THREE.Vector3(
          attackGoalX - this.ball.position.x,
          0,
          aimZ - this.ball.position.z
        );
        const distToGoal = Math.max(4.0, goalVec.length());
        const shootDir = goalVec.normalize();

        // Trigger Jumping Power Header or Torpedo Diving Header animation
        const hStyle = p.triggerHeaderAction(this.ball.position, shootDir);

        // Smooth magnetic aerial alignment so player's forehead meets the ball cleanly
        p.position.x = THREE.MathUtils.lerp(p.position.x, this.ball.position.x - shootDir.x * 0.22, 0.52);
        p.position.z = THREE.MathUtils.lerp(p.position.z, this.ball.position.z - shootDir.z * 0.22, 0.52);
        p.group.position.copy(p.position);

        // Compute downward/driven ballistic vertical velocity so headers hit the goal mouth accurately!
        const hSpeed = (22.5 + headerPower * 12.5) * p.shootStat;
        const effHorizSpd = hSpeed * this.ball.getConfig().speedFactor;
        const tGoal = Math.min(1.65, (distToGoal / Math.max(14, effHorizSpd)) * 1.08);
        const targetGoalY =
          hStyle === 'DIVING' || distToGoal < 13.5
            ? 0.72 + headerPower * 0.95
            : 1.15 + headerPower * 1.3;
        const headerLoftY = THREE.MathUtils.clamp(
          (targetGoalY - this.ball.position.y + 0.5 * 21.5 * tGoal * tGoal) / tGoal,
          -6.0,
          9.2
        );
        const headerSpin = -moveWorldZ * 0.55 * p.curveStat * fwdSign;

        this.pendingOffsideReceiverId = null;
        this.ball.kick(shootDir, hSpeed, headerLoftY, headerSpin, p.id, p.team, 'NONE');
        this.ball.isShot = true;
        this.ball.isHeaderShot = true;
        this.ball.spawnImpactBurst(this.ball.position, 0xfacc15, 1.95);
        this.stadium.spawnParticles(this.ball.position, 'HEADER', 18);
        this.audio.playHeaderHit(hStyle === 'DIVING');

        if (this.matchState === 'FREE_KICK_PLAY') {
          this.matchState = 'PLAYING';
        }

        if (hStyle === 'DIVING') {
          this.showBanner('🦅 DIVING HEADER!!', `${p.starName} 몸을 날리는 환상적인 다이빙 헤딩 슛!`, 'banner-goal', 1.9);
          this.commentary.announce(`${p.starName} 몸을 완전히 날렸습니다!! 폭발적인 다이빙 헤딩 슛!!`, 'high');
        } else {
          this.showBanner('💥 POWER HEADER!!', `${p.starName} 수비 위로 솟구치는 타점 높은 점프 헤딩 슛!`, 'banner-setpiece', 1.8);
          this.commentary.announce(`${p.starName} 높은 타점에서 내리꽂는 강력한 점프 헤딩 슛!!`, 'high');
        }
        return;
      }

      // Aerial Header Pass (땅볼 헤딩 떨구기 패스 / 높은 헤딩 백헤더 패스)
      if (input.triggerPass || input.triggerThrough) {
        const isHighHeaderPass = input.triggerThrough;
        input.triggerPass = false;
        input.triggerThrough = false;

        const passMate = this.findBestTeammateForPass(
          p,
          new THREE.Vector3(moveWorldX, 0, moveWorldZ),
          isHighHeaderPass ? 'LOFTED' : 'GROUND'
        );
        const passDir = passMate
          ? passMate.position.clone().sub(this.ball.position).setY(0).normalize()
          : new THREE.Vector3(fwdSign, 0, moveWorldZ * 0.4).normalize();

        if (passMate) {
          this.checkPassForOffside(p, passMate);
        }
        p.triggerHeaderAction(this.ball.position, passDir);
        this.ball.kick(
          passDir,
          isHighHeaderPass ? 16.5 : 15.5,
          isHighHeaderPass ? 7.8 : -1.5,
          0,
          p.id,
          p.team,
          isHighHeaderPass ? 'LOFTED' : 'GROUND'
        );
        this.ball.spawnImpactBurst(this.ball.position, 0x38bdf8, 1.35);
        this.stadium.spawnParticles(this.ball.position, 'HEADER', 10);
        this.audio.playHeaderHit(false);
        this.commentary.announce(`${p.starName} 감각적인 헤딩 패스로 동료에게 연결합니다!`, 'low');

        if (passMate && !(slot === 'P1' && this.acePlayerLock)) {
          const isPartnerAlreadyControlling =
            this.isCoopActive &&
            ((slot === 'P1' && passMate === this.controlledPlayer2) ||
              (slot === 'P2' && passMate === this.controlledPlayer));
          if (!isPartnerAlreadyControlling) {
            if (slot === 'P2') this.setControlledPlayer2(passMate);
            else this.setControlledPlayer(passMate);
          }
        }
        return;
      }
    }

    const canKickBall =
      this.ball.ownerId === p.id ||
      (this.ball.ownerId === null && this.ball.position.y < 1.35 && horizDistToBall < 1.88);

    if (canKickBall) {
      // 1) Ground / Low-Volley Shoot
      if (input.triggerShootWithPower !== null) {
        const power = input.triggerShootWithPower;
        input.triggerShootWithPower = null;

        const goalTarget = new THREE.Vector3(
          attackGoalX,
          0,
          THREE.MathUtils.clamp(moveWorldZ * 4.8, -Stadium.GOAL_HALF_WIDTH + 0.6, Stadium.GOAL_HALF_WIDTH - 0.6)
        );
        const shootDir = goalTarget.sub(p.position).normalize();
        const speed = (20.5 + power * 15.5) * p.shootStat;
        const loft = 2.8 + power * 6.8;

        // If shooting with straight aim (near zero lateral steer) and solid power, trigger a Knuckleball Power Shot!
        const isKnuckleAim = Math.abs(moveWorldZ) < 0.22 && power >= 0.62;
        const curveSpin = isKnuckleAim ? 0 : -moveWorldZ * 1.15 * p.curveStat * fwdSign;

        p.kickAnimTimer = 0.28;
        this.pendingOffsideReceiverId = null;
        this.ball.kick(shootDir, speed, loft, curveSpin, p.id, p.team, 'NONE');
        this.ball.isShot = true;
        this.ball.isKnuckleShot = isKnuckleAim;
        this.stadium.spawnParticles(this.ball.position, 'GRASS', 12);

        this.audio.playKick(power);
        if (isKnuckleAim) {
          this.commentary.announce(`${p.starName} 흔들리는 무회전 강슛(KNUCKLEBALL) 작렬!!`, 'high');
          this.showBanner('🌀 KNUCKLEBALL SHOT!', `${p.starName} 회전 없이 요동치는 무회전 슛!`, 'banner-setpiece', 1.8);
        } else {
          this.commentary.announce(`${p.starName} 강력한 슈팅!!`, 'normal');
        }
      }

      // 2) 땅볼 패스 (GROUND PASS — 잔디 위를 낮고 빠르게 미끄러지는 정교한 연결!)
      if (input.triggerPass) {
        input.triggerPass = false;
        const passTarget = this.findBestTeammateForPass(
          p,
          new THREE.Vector3(moveWorldX, 0, moveWorldZ),
          'GROUND'
        );
        let passDir = new THREE.Vector3(Math.sin(p.facingAngle), 0, Math.cos(p.facingAngle));
        let groundSpeed = 19.5;

        if (passTarget) {
          this.checkPassForOffside(p, passTarget);
          const leadPos = passTarget.position
            .clone()
            .addScaledVector(passTarget.velocity, 0.22);
          const toTarget = leadPos.sub(p.position).setY(0);
          const dist = toTarget.length();
          if (dist > 0.2) {
            passDir = toTarget.normalize();
          }
          groundSpeed = THREE.MathUtils.clamp(16.5 + dist * 0.38, 18.0, 26.5);
        }

        p.kickAnimTimer = 0.22;
        this.ball.kick(passDir, groundSpeed, 0, 0, p.id, p.team, 'GROUND');
        this.ball.spawnImpactBurst(this.ball.position, 0x00e5ff, 1.15);
        this.stadium.spawnParticles(this.ball.position, 'GRASS', 8);
        this.audio.playKick(0.52);

        if (passTarget && !(slot === 'P1' && this.acePlayerLock)) {
          const isPartnerAlreadyControlling =
            this.isCoopActive &&
            ((slot === 'P1' && passTarget === this.controlledPlayer2) ||
              (slot === 'P2' && passTarget === this.controlledPlayer));
          if (!isPartnerAlreadyControlling) {
            if (slot === 'P2') this.setControlledPlayer2(passTarget);
            else this.setControlledPlayer(passTarget);
          } else {
            this.commentary.announce(
              `${p.starName} 선수가 파트너 ${passTarget.starName} 선수에게 정확한 땅볼 패스를 찔러줍니다!`,
              'low'
            );
          }
        }
      }

      // 3) 높은 패스 / 로빙 크로스 (HIGH / LOFTED PASS — 수비 키를 넘겨 헤딩 타점으로 띄워주는 패스!)
      if (input.triggerThrough) {
        input.triggerThrough = false;
        const targetMate = this.findBestTeammateForPass(
          p,
          new THREE.Vector3(moveWorldX, 0, moveWorldZ),
          'LOFTED'
        );

        const isWingCross = p.position.x * fwdSign > 14 && Math.abs(p.position.z) > 10.5;
        let leadSpot = p.position
          .clone()
          .add(new THREE.Vector3(fwdSign * 16, 0, moveWorldZ * 8));

        if (targetMate) {
          this.checkPassForOffside(p, targetMate);
          if (isWingCross) {
            // Pinpoint aerial cross into the penalty box header zone!
            const boxX = isHome
              ? THREE.MathUtils.clamp(Math.max(targetMate.position.x + 5.0, 40.5), 35.0, 46.5)
              : THREE.MathUtils.clamp(Math.min(targetMate.position.x - 5.0, -40.5), -46.5, -35.0);
            const boxZ = THREE.MathUtils.clamp(targetMate.position.z * 0.55, -7.5, 7.5);
            leadSpot.set(boxX, 0, boxZ);
          } else {
            // High lobbed pass into forward stride
            leadSpot.set(
              THREE.MathUtils.clamp(targetMate.position.x + fwdSign * 4.8, -48, 48),
              0,
              THREE.MathUtils.clamp(targetMate.position.z + targetMate.velocity.z * 0.35, -29, 29)
            );
          }

          if (!(slot === 'P1' && this.acePlayerLock)) {
            const isPartnerAlreadyControlling =
              this.isCoopActive &&
              ((slot === 'P1' && targetMate === this.controlledPlayer2) ||
                (slot === 'P2' && targetMate === this.controlledPlayer));
            if (!isPartnerAlreadyControlling) {
              if (slot === 'P2') this.setControlledPlayer2(targetMate);
              else this.setControlledPlayer(targetMate);
            }
          }
        }

        const toSpot = leadSpot.clone().sub(p.position).setY(0);
        const dist = Math.max(7.5, toSpot.length());
        const dir = toSpot.normalize();

        // Ballistic loft calculation so ball peaks at ~2.8m-4.6m and descends right into the Drop-Zone Ring at ~1.68m header height!
        const loftY = THREE.MathUtils.clamp(9.6 + dist * 0.125, 10.0, 13.8);
        const g = 21.5;
        const disc = Math.max(4, loftY * loftY - 2 * g * 1.25);
        const tStrike = (loftY + Math.sqrt(disc)) / g;
        const rawSpeed = THREE.MathUtils.clamp(
          dist / (tStrike * 0.92 * this.ball.getConfig().speedFactor),
          9.5,
          25.5
        );
        const curveSpin =
          (p.position.z > 5 ? 0.38 : p.position.z < -5 ? -0.38 : 0.18) * p.curveStat * fwdSign;

        p.kickAnimTimer = 0.28;
        this.ball.kick(dir, rawSpeed, loftY, curveSpin, p.id, p.team, 'LOFTED');
        this.ball.spawnImpactBurst(this.ball.position, 0xfbbf24, 1.45);
        this.stadium.spawnParticles(this.ball.position, 'LOFT', 14);
        this.audio.playLoftedPass();

        if (isWingCross) {
          this.commentary.announce(`${p.starName} 골문 앞으로 높게 크로스를 올립니다! 헤딩 슛 찬스!!`, 'normal');
        } else {
          this.commentary.announce(`${p.starName} 수비 머리 위를 넘기는 정교한 높은 로빙 패스!`, 'low');
        }
      }
    } else {
      // 🌟 Star Ace 1-Player Lock Mode: Call for Ground Pass (K), Lofted Through/Cross (L), or Teammate Shoot (Space/J)!
      if (slot === 'P1' && this.acePlayerLock && !isBallAirborne && this.ball.ownerId) {
        const aiOwner = this.homePlayers.find(
          (m) => m.id === this.ball.ownerId && m !== p && !m.isControlled && !m.isSentOff
        );
        if (aiOwner) {
          if (input.triggerPass) {
            input.triggerPass = false;
            this.checkPassForOffside(aiOwner, p);
            const leadPos = p.position.clone().addScaledVector(p.velocity, 0.24);
            const toAce = leadPos.sub(aiOwner.position).setY(0);
            const dist = Math.max(2, toAce.length());
            const gSpd = THREE.MathUtils.clamp(17.5 + dist * 0.4, 18.5, 27.0);
            aiOwner.kickAnimTimer = 0.24;
            this.ball.kick(toAce.normalize(), gSpd, 0, 0, aiOwner.id, 'HOME', 'GROUND');
            this.ball.spawnImpactBurst(this.ball.position, 0x00e5ff, 1.25);
            this.audio.playKick(0.58);
            this.showBanner(`📣 패스 콜! (${aiOwner.starName} ➡️ ${p.starName})`, '동료에게 땅볼 패스를 요청했습니다!', 'banner-clean', 1.3);
            return;
          }
          if (input.triggerThrough) {
            input.triggerThrough = false;
            this.checkPassForOffside(aiOwner, p);
            const leadSpot = new THREE.Vector3(
              THREE.MathUtils.clamp(p.position.x + 5.2, -45, 47),
              0,
              THREE.MathUtils.clamp(p.position.z + p.velocity.z * 0.35, -28, 28)
            );
            const toSpot = leadSpot.sub(aiOwner.position).setY(0);
            const dist = Math.max(8, toSpot.length());
            const loftY = THREE.MathUtils.clamp(9.8 + dist * 0.12, 10.2, 13.5);
            const tS = (loftY + Math.sqrt(Math.max(4, loftY * loftY - 53))) / 21.5;
            const lSpd = THREE.MathUtils.clamp(dist / (tS * 0.92 * this.ball.getConfig().speedFactor), 10, 25);
            aiOwner.kickAnimTimer = 0.28;
            this.ball.kick(toSpot.normalize(), lSpd, loftY, 0.25, aiOwner.id, 'HOME', 'LOFTED');
            this.ball.spawnImpactBurst(this.ball.position, 0xfbbf24, 1.4);
            this.audio.playLoftedPass();
            this.showBanner(`📣 스루·크로스 콜! (${aiOwner.starName} ➡️ ${p.starName})`, '침투 공간으로 로빙 패스를 호출했습니다! 헤딩/침투 찬스!', 'banner-setpiece', 1.5);
            return;
          }
          if (input.triggerShootWithPower !== null) {
            const pwr = input.triggerShootWithPower;
            input.triggerShootWithPower = null;
            const aimZ = (Math.random() < 0.5 ? -1 : 1) * (1.8 + Math.random() * 1.4);
            const sDir = new THREE.Vector3(Stadium.HALF_LENGTH - aiOwner.position.x, 0, aimZ - aiOwner.position.z).normalize();
            aiOwner.kickAnimTimer = 0.28;
            this.ball.kick(sDir, (22 + pwr * 12) * aiOwner.shootStat, 4.2 + pwr * 3.5, 0.4, aiOwner.id, 'HOME', 'NONE');
            this.ball.isShot = true;
            this.audio.playKick(0.85);
            this.showBanner(`📣 동료 슛 지시! (${aiOwner.starName})`, '보유 동료에게 즉시 중거리 슈팅을 지시했습니다!', 'banner-setpiece', 1.4);
            return;
          }
        }
      }

      if (!isBallAirborne) {
        input.triggerShootWithPower = null;
      }
      input.triggerPass = false;
      input.triggerThrough = false;
    }
  }

  private checkPassForOffside(passer: Player, receiver: Player): void {
    this.pendingOffsideReceiverId = null;
    if (passer.team === 'HOME') {
      const offLine = this.northLinesman.offsideLineX;
      if (receiver.position.x > 3.0 && receiver.position.x > passer.position.x + 1.5 && receiver.position.x > offLine + 2.2) {
        this.pendingOffsideReceiverId = receiver.id;
        this.pendingOffsideLineX = offLine;
      }
    } else {
      const offLine = this.southLinesman.offsideLineX;
      if (receiver.position.x < -3.0 && receiver.position.x < passer.position.x - 1.5 && receiver.position.x < offLine - 2.2) {
        this.pendingOffsideReceiverId = receiver.id;
        this.pendingOffsideLineX = offLine;
      }
    }
  }

  private findBestTeammateForPass(
    passer: Player,
    inputDir: THREE.Vector3,
    passStyle: boolean | 'GROUND' | 'LOFTED'
  ): Player | null {
    const isLofted = passStyle === true || passStyle === 'LOFTED';
    const mates = (passer.team === 'HOME' ? this.homePlayers : this.awayPlayers).filter(
      (m) => m !== passer && !m.isSentOff && m.role !== 'GK'
    );
    if (mates.length === 0) return null;

    const isWingCross =
      isLofted &&
      ((passer.team === 'HOME' && passer.position.x > 14) ||
        (passer.team === 'AWAY' && passer.position.x < -14)) &&
      Math.abs(passer.position.z) > 10.5;

    const desiredDir =
      inputDir.lengthSq() > 0.04
        ? inputDir.clone().normalize()
        : isWingCross
        ? new THREE.Vector3(passer.team === 'HOME' ? 0.45 : -0.45, 0, -Math.sign(passer.position.z) * 0.88).normalize()
        : new THREE.Vector3(passer.team === 'HOME' ? 1 : -1, 0, 0);

    let best: Player = mates[0];
    let bestScore = -Infinity;

    for (const m of mates) {
      const toMate = m.position.clone().sub(passer.position);
      const dist = toMate.length();
      const maxDist = isLofted ? 48 : 38;
      if (dist < 2 || dist > maxDist) continue;
      toMate.normalize();
      const align = toMate.dot(desiredDir);
      const forwardProgress = passer.team === 'HOME' ? m.position.x : -m.position.x;
      const forwardBonus = isLofted ? forwardProgress * 0.038 + (dist > 10 ? 0.35 : -0.2) : 0;
      const boxBonus =
        isWingCross && forwardProgress > 28 && Math.abs(m.position.z) < 16 ? 0.85 : 0;
      const isHumanPartner =
        this.isCoopActive &&
        passer.team === 'HOME' &&
        (m === this.controlledPlayer || m === this.controlledPlayer2);
      const partnerBonus = isHumanPartner && align > 0.12 ? 0.78 : 0;
      const distPenalty = isLofted ? Math.abs(dist - 22) * 0.018 : dist * 0.034;
      const score = align * 2.2 - distPenalty + forwardBonus + boxBonus + partnerBonus;
      if (score > bestScore) {
        bestScore = score;
        best = m;
      }
    }
    return best;
  }

  private updatePlayerAI(p: Player, dt: number): void {
    if (
      p.slideTimer > 0 ||
      p.fallenTimer > 0 ||
      p.diveTimer > 0 ||
      p.headerTimer > 0 ||
      p.celebrationTimer > 0
    ) {
      return;
    }

    // AI Player Protest / Dissent Rush toward Referee!
    if (p.protestTimer > 0 && p.protestTarget) {
      const toRef = this.referee.position.clone().sub(p.position).setY(0);
      const distRef = toRef.length();
      p.facingAngle = Math.atan2(toRef.x, toRef.z);
      if (distRef > 2.25) {
        toRef.normalize();
        p.velocity.set(toRef.x * 5.8, 0, toRef.z * 5.8);
      } else {
        p.velocity.multiplyScalar(0.5);
      }
      return;
    }

    const isAway = p.team === 'AWAY';
    const diff = DIFFICULTY_PROFILES[this.difficulty];

    // 1. Goalkeeper AI
    if (p.role === 'GK') {
      const goalX = p.team === 'HOME' ? -Stadium.HALF_LENGTH + 1.4 : Stadium.HALF_LENGTH - 1.4;
      const trackRatio = isAway ? 0.36 * Math.min(1.25, diff.aiGkSpeedMult) : 0.36;
      const targetZ = THREE.MathUtils.clamp(this.ball.position.z * trackRatio, -4.6, 4.6);
      const gkTarget = new THREE.Vector3(goalX, 0, targetZ);

      const ballSpeedX = p.team === 'HOME' ? -this.ball.velocity.x : this.ball.velocity.x;
      const distToGoalX = Math.abs(this.ball.position.x - goalX);
      const diveTriggerSpeed = isAway ? 12.5 / diff.aiGkSpeedMult : 11;
      const diveDetectDist = isAway ? 14.5 * diff.aiGkSpeedMult : 15;
      if (ballSpeedX > diveTriggerSpeed && distToGoalX < diveDetectDist && Math.abs(this.ball.position.z) < 7.5) {
        const predictedZ = this.ball.position.z + this.ball.velocity.z * (distToGoalX / ballSpeedX);
        const diffZ = predictedZ - p.position.z;
        const diveThreshold = isAway ? 1.55 / diff.aiGkSpeedMult : 1.35;
        if (Math.abs(diffZ) > diveThreshold) {
          p.triggerGKDive(Math.sign(diffZ));
          return;
        }
      }

      const gkSpd = isAway ? diff.aiGkSpeedMult : 1.0;
      const toTarget = gkTarget.sub(p.position);
      p.velocity.x = toTarget.x * 5.0 * gkSpd;
      p.velocity.z = toTarget.z * 5.5 * gkSpd;
      p.facingAngle = p.team === 'HOME' ? Math.PI / 2 : -Math.PI / 2;

      if (this.ball.ownerId === p.id) {
        const clearDir = new THREE.Vector3(p.team === 'HOME' ? 1 : -1, 0, (Math.random() - 0.5) * 0.5).normalize();
        p.kickAnimTimer = 0.25;
        this.ball.kick(clearDir, 24, 6.5, 0, p.id, p.team);
        this.audio.playKick(0.8);
      }
      return;
    }

    // 2. Outfield AI when THIS player has the ball
    if (this.ball.ownerId === p.id) {
      const attackGoalX = p.team === 'HOME' ? Stadium.HALF_LENGTH : -Stadium.HALF_LENGTH;
      const toGoal = new THREE.Vector3(attackGoalX - p.position.x, 0, -p.position.z);
      const distToGoal = toGoal.length();
      toGoal.normalize();

      const gkShootBoost = this.userRole === 'GOALKEEPER' && isAway ? 1.65 : 1.0;
      const shootFreq = (isAway ? 2.2 * diff.aiShootFreqMult : 2.2) * gkShootBoost;
      const maxShootDist =
        this.userRole === 'GOALKEEPER' && isAway
          ? 30
          : isAway && (this.difficulty === 'HARD' || this.difficulty === 'LEGEND')
          ? 27
          : 24;
      if (distToGoal < maxShootDist && Math.random() < dt * shootFreq) {
        // On HARD/LEGEND, AI aims deliberately toward corners; on EASY, wider scatter
        let aimZ = (Math.random() - 0.5) * (Stadium.GOAL_HALF_WIDTH * 1.5);
        if (isAway && (this.difficulty === 'HARD' || this.difficulty === 'LEGEND')) {
          aimZ = (Math.random() < 0.5 ? -1 : 1) * (2.2 + Math.random() * 1.4);
        } else if (isAway && this.difficulty === 'EASY') {
          aimZ = (Math.random() - 0.5) * (Stadium.GOAL_HALF_WIDTH * 2.2);
        }
        const shotDir = new THREE.Vector3(attackGoalX - p.position.x, 0, aimZ - p.position.z).normalize();
        p.kickAnimTimer = 0.26;
        const shotSpd = 25.0 * p.shootStat * (isAway ? diff.aiShootSpeedMult : 1.0);
        this.ball.kick(shotDir, shotSpd, 4.4, (Math.random() - 0.5) * 1.1, p.id, p.team);
        this.audio.playKick(0.85);
        this.commentary.announce(`${p.starName} 과감한 중거리 슈팅!`, 'normal');
        return;
      }

      const opponents = p.team === 'HOME' ? this.awayPlayers : this.homePlayers;
      const closestOpp = opponents.find(
        (opp) => !opp.isSentOff && opp.position.distanceTo(p.position) < 4.2
      );
      const passFreq = isAway ? 2.5 * diff.aiPassFreqMult : 2.5;
      if (closestOpp && Math.random() < dt * passFreq) {
        const useLofted = Math.random() < 0.28;
        const mate = this.findBestTeammateForPass(p, toGoal, useLofted ? 'LOFTED' : 'GROUND');
        if (mate) {
          this.checkPassForOffside(p, mate);
          const toMate = mate.position.clone().sub(p.position).setY(0);
          const dMate = Math.max(6, toMate.length());
          const passDir = toMate.normalize();
          p.kickAnimTimer = 0.24;
          if (useLofted && dMate > 11) {
            const loftY = THREE.MathUtils.clamp(9.4 + dMate * 0.12, 9.8, 12.8);
            const tS = (loftY + Math.sqrt(Math.max(4, loftY * loftY - 53))) / 21.5;
            const lSpd = THREE.MathUtils.clamp(
              dMate / (tS * 0.92 * this.ball.getConfig().speedFactor),
              10,
              23
            );
            this.ball.kick(passDir, lSpd, loftY, 0.2, p.id, p.team, 'LOFTED');
            this.audio.playLoftedPass();
          } else {
            const gSpd = THREE.MathUtils.clamp(16.0 + dMate * 0.35, 17.5, 24.5);
            this.ball.kick(passDir, gSpd, 0, 0, p.id, p.team, 'GROUND');
            this.audio.playKick(0.55);
          }
          return;
        }
      }

      const dribbleSpd = 7.6 * p.speedStat * (isAway ? diff.aiSpeedMult : 1.0);
      p.velocity.set(toGoal.x * dribbleSpd, 0, toGoal.z * dribbleSpd);
      return;
    }

    // 3. Outfield AI without ball (Smart Aerial Drop-Zone Positioning & AI Headers)
    const chaseTargetPos =
      this.ball.ownerId === null && this.ball.hasAerialDropTarget
        ? this.ball.predictedLandingPos
        : this.ball.position;

    // Allow AI players to contest aerial balls with headers if no human controller is right at the ball
    if (
      this.ball.ownerId === null &&
      this.ball.flightElapsed > 0.42 &&
      this.ball.position.y >= 1.35 &&
      this.ball.position.y <= 3.35
    ) {
      const hDist = Math.hypot(p.position.x - this.ball.position.x, p.position.z - this.ball.position.z);
      const p1Dist = this.controlledPlayer
        ? Math.hypot(
            this.controlledPlayer.position.x - this.ball.position.x,
            this.controlledPlayer.position.z - this.ball.position.z
          )
        : 99;
      const p2Dist =
        this.hasActiveSecondHuman && this.controlledPlayer2
          ? Math.hypot(
              this.controlledPlayer2.position.x - this.ball.position.x,
              this.controlledPlayer2.position.z - this.ball.position.z
            )
          : 99;
      const humanHasPriority = p1Dist < 3.3 || p2Dist < 3.3;

      if (hDist < 1.55 && !humanHasPriority && p.id !== this.ball.lastKickerId) {
        if (isAway) {
          const attackGoalX = -Stadium.HALF_LENGTH;
          const distGoal = Math.abs(this.ball.position.x - attackGoalX);
          if (distGoal < 22) {
            const hDir = new THREE.Vector3(
              attackGoalX - this.ball.position.x,
              0,
              (Math.random() - 0.5) * 5 - this.ball.position.z
            ).normalize();
            p.triggerHeaderAction(this.ball.position, hDir);
            this.ball.kick(hDir, 23 * diff.aiShootSpeedMult, 1.8, 0, p.id, 'AWAY', 'NONE');
            this.ball.isShot = true;
            this.ball.isHeaderShot = true;
            this.ball.spawnImpactBurst(this.ball.position, 0xff4081, 1.5);
            this.audio.playHeaderHit(false);
            this.commentary.announce(`${p.starName} 위협적인 공중볼 헤딩 슛!`, 'normal');
            return;
          } else if (this.ball.position.x > 26 && Math.random() < 0.45 * diff.aiStealMult) {
            // Away defender defensive header clearance
            const clearDir = new THREE.Vector3(-1, 0, (Math.random() - 0.5) * 0.9).normalize();
            p.triggerHeaderAction(this.ball.position, clearDir);
            this.ball.kick(clearDir, 19, 6.8, 0, p.id, 'AWAY', 'LOFTED');
            this.audio.playHeaderHit(false);
            this.commentary.announce(`수비수 ${p.starName} 높이 점프해 머리로 걷어냅니다!`, 'low');
            return;
          }
        }
      }
    }

    const teamPlayers = (p.team === 'HOME' ? this.homePlayers : this.awayPlayers).filter(
      (m) => !m.isSentOff && m.role !== 'GK'
    );

    let closestChaser = teamPlayers[0];
    let minBallDist = Infinity;
    for (const m of teamPlayers) {
      if (m.isControlled) continue;
      const d = Math.hypot(m.position.x - chaseTargetPos.x, m.position.z - chaseTargetPos.z);
      if (d < minBallDist) {
        minBallDist = d;
        closestChaser = m;
      }
    }

    const teamHasHumanFielder =
      p.team === 'HOME' ? this.userRole === 'PLAYER' : this.isVersus2P;

    if (p === closestChaser && (!teamHasHumanFielder || this.ball.ownerId === null || this.acePlayerLock)) {
      const toBall = chaseTargetPos.clone().sub(p.position);
      toBall.y = 0;
      const dist = toBall.length();
      if (dist > 0.5) {
        toBall.normalize();
        const chaseSpd = 7.6 * p.speedStat * (isAway ? diff.aiSpeedMult : 1.0);
        p.velocity.set(toBall.x * chaseSpd, 0, toBall.z * chaseSpd);
      }

      const ballOwner = this.players.find((pl) => pl.id === this.ball.ownerId);
      const refTackleBoost = this.userRole === 'REFEREE' ? 1.55 : 1.0;
      const canAiTackle =
        ballOwner &&
        ballOwner.team !== p.team &&
        (!teamHasHumanFielder || this.acePlayerLock) &&
        dist > 1.5 &&
        dist < 3.4;
      if (canAiTackle && Math.random() < dt * 0.65 * diff.aiTackleFreqMult * refTackleBoost) {
        p.triggerSlideTackle(toBall);
      }
      return;
    }

    // Tactical formation shift (Attack vs Balanced vs Defend)
    let stanceOffset = 0;
    if (p.team === 'HOME') {
      stanceOffset = this.tacticalStance === 'ATTACK' ? 9.5 : this.tacticalStance === 'DEFEND' ? -8.5 : 0;
    }

    const shiftX = this.ball.position.x * 0.42 + stanceOffset;
    const shiftZ = this.ball.position.z * 0.28;
    const targetX = THREE.MathUtils.clamp(p.homePosition.x + shiftX, -46, 46);
    const targetZ = THREE.MathUtils.clamp(p.homePosition.z + shiftZ, -30, 30);

    const toForm = new THREE.Vector3(targetX - p.position.x, 0, targetZ - p.position.z);
    const distForm = toForm.length();
    if (distForm > 1.2) {
      toForm.normalize();
      const spd = Math.min(6.8, distForm * 1.6) * (isAway ? diff.aiSpeedMult : 1.0);
      p.velocity.set(toForm.x * spd, 0, toForm.z * spd);
    } else {
      p.velocity.multiplyScalar(0.75);
    }
  }

  private checkSlideTacklesAndFouls(): void {
    for (const tackler of this.players) {
      if (tackler.isSentOff || tackler.slideTimer <= 0 || tackler.slideHasDealtContact) continue;

      const opponents = tackler.team === 'HOME' ? this.awayPlayers : this.homePlayers;
      const distToBall = tackler.position.distanceTo(this.ball.position);

      for (const victim of opponents) {
        if (victim.isSentOff || victim.fallenTimer > 0 || victim.skillTimer > 0) continue;

        const distToVictim = tackler.position.distanceTo(victim.position);
        if (distToVictim < 1.68) {
          tackler.slideHasDealtContact = true;

          const victimFacingVec = new THREE.Vector3(
            Math.sin(victim.facingAngle),
            0,
            Math.cos(victim.facingAngle)
          );
          const tackleApproachVec = victim.position.clone().sub(tackler.position).normalize();
          const isBackTackle = tackleApproachVec.dot(victimFacingVec) > 0.35;

          const wonBallCleanly =
            !isBackTackle &&
            distToBall < 1.35 &&
            distToBall < distToVictim - 0.12 &&
            Math.random() < 0.45;

          if (wonBallCleanly) {
            this.ball.ownerId = tackler.id;
            this.ball.lastTouchTeam = tackler.team;
            victim.triggerFallDown(0.7);
            this.audio.playTackleHit(false);
            this.showBanner('CLEAN TACKLE! 🛡️', '공을 먼저 정확하게 건드린 정당한 태클!', 'banner-clean', 1.4);
            this.commentary.announce(`${tackler.starName} 깔끔한 슬라이딩 태클로 공만 쏙 빼냅니다!`, 'low');
            return;
          }

          const foulPos = victim.position.clone();
          const defendingSideX = tackler.team === 'HOME' ? -1 : 1;
          const inDefendingPenaltyBox =
            foulPos.x * defendingSideX > Stadium.HALF_LENGTH - Stadium.PENALTY_BOX_DEPTH &&
            Math.abs(foulPos.z) < Stadium.PENALTY_BOX_HALF_WIDTH;

          let cardType: CardType = 'YELLOW';
          let reasonKo = '상대 다리를 가격한 거친 슬라이딩 태클 반칙!';

          if (tackler.yellowCards >= 1) {
            cardType = 'SECOND_YELLOW_RED';
            reasonKo = '경고 2회 누적(옐로카드 2장)으로 인한 레드카드 퇴장!';
          } else if (isBackTackle && (inDefendingPenaltyBox || Math.random() < 0.55)) {
            cardType = 'DIRECT_RED';
            reasonKo = '위험한 후방 백태클 반칙으로 다이렉트 레드카드!';
          } else if (inDefendingPenaltyBox) {
            cardType = 'YELLOW';
            reasonKo = '페널티 박스 안쪽 깊은 태클 반칙!';
          }

          if (this.userRole === 'REFEREE') {
            if (!this.pendingRefIncident) {
              victim.triggerFallDown(2.2);
              this.audio.playTackleHit(true);
              const victimTeamPlayers = victim.team === 'HOME' ? this.homePlayers : this.awayPlayers;
              const mateHasChance = victimTeamPlayers.some(
                (m) => m !== victim && !m.isSentOff && m.position.distanceTo(this.ball.position) < 6.5
              );
              const advRec = !inDefendingPenaltyBox && cardType !== 'DIRECT_RED' && mateHasChance;
              const recLabel =
                cardType === 'DIRECT_RED'
                  ? '🟥 다이렉트 레드카드'
                  : cardType === 'SECOND_YELLOW_RED'
                  ? '🟨🟥 경고 누적 퇴장'
                  : cardType === 'YELLOW'
                  ? '🟨 옐로카드'
                  : '📢 파울(주의)';
              this.createPendingRefIncident({
                kind: 'FOUL',
                offenderId: tackler.id,
                offenderTeam: tackler.team,
                victimId: victim.id,
                position: foulPos,
                isPenaltyBox: inDefendingPenaltyBox,
                recommendedCard: cardType,
                advantageRecommended: advRec,
                summaryKo: `${tackler.teamConfig.flag} ${tackler.starName} 거친 태클! ${inDefendingPenaltyBox ? '[페널티 박스 안!]' : ''}${advRec ? ' (공격 어드밴티지 가능)' : ''}`,
                varClueKo: `📺 VAR 판독: ${reasonKo} (권장 판정: ${recLabel}${inDefendingPenaltyBox ? ' + PK' : ''})`,
                maxTime: 4.8
              });
            }
            return;
          }

          this.commitFoul({
            offenderId: tackler.id,
            offenderTeam: tackler.team,
            victimId: victim.id,
            foulPosition: foulPos,
            isPenaltyBox: inDefendingPenaltyBox,
            cardType,
            reasonKo,
            severity: isBackTackle ? 0.95 : 0.7,
            useVarCheck: inDefendingPenaltyBox && Math.random() < 0.45
          });
          return;
        }
      }
    }
  }

  private updateFoulCinematic(dt: number): void {
    this.stateTimer -= dt;
    this.ball.update(dt);

    const offender = this.players.find((p) => p.id === this.activeFoul?.offenderId);
    for (const p of this.players) {
      p.update(dt);
    }

    if (offender) {
      this.referee.updateFoulSequence(dt, offender);

      if (this.referee.isShowingCard && !this.cardSoundPlayed) {
        this.cardSoundPlayed = true;
        this.audio.playCardSound(this.activeFoul?.cardType === 'DIRECT_RED');
      }
      if (
        this.activeFoul?.cardType === 'SECOND_YELLOW_RED' &&
        this.stateTimer < 1.7 &&
        !this.secondCardSoundPlayed
      ) {
        this.secondCardSoundPlayed = true;
        this.audio.playCardSound(true);
      }
    }

    if (this.stateTimer <= 0 && this.activeFoul) {
      if (offender && offender.redCard) {
        offender.isSentOff = true;
        offender.group.visible = false;
        if (this.controlledPlayer === offender) {
          this.switchToNearestHomePlayer('P1');
        }
        if (this.controlledPlayer2 === offender) {
          this.switchToNearestHomePlayer('P2');
        }
      }

      const attackingTeam: 'HOME' | 'AWAY' =
        this.activeFoul.offenderTeam === 'HOME' ? 'AWAY' : 'HOME';

      if (this.activeFoul.isPenaltyBox) {
        this.enterPenaltySetup(attackingTeam);
      } else {
        this.enterFreeKickSetup(attackingTeam, this.activeFoul.foulPosition);
      }
    }
  }

  private updateSetPiecePartnerMovement(dt: number): void {
    if (!this.isCoopActive || !this.controlledPlayer2 || this.controlledPlayer2 === this.setPieceKicker) {
      return;
    }
    const p2 = this.controlledPlayer2;
    const mv = this.controls.p2.moveVec;
    if (mv.lengthSq() > 0.02) {
      const spd = 7.8 * p2.speedStat;
      p2.velocity.set(mv.x * spd, 0, mv.y * spd);
    } else {
      p2.velocity.multiplyScalar(0.75);
    }
    p2.update(dt, this.controls.p2.isSprinting);
  }

  private updateThrowInSetup(dt: number): void {
    const isHomeUser =
      this.setPieceTeam === 'HOME' &&
      this.userRole === 'PLAYER' &&
      !(this.acePlayerLock && this.setPieceKicker !== this.controlledPlayer);
    const isAwayUser = this.setPieceTeam === 'AWAY' && this.isVersus2P;
    const isUser = isHomeUser || isAwayUser;
    const activeCtrl = isAwayUser ? this.controls.p2 : this.controls;

    if (this.userRole === 'REFEREE') {
      this.referee.updateUserControl(dt, this.controls.moveVec, this.controls.isSprinting, this.ball.position, this.cameraMode);
    }
    if (isUser) {
      this.setPieceAimYaw -= activeCtrl.moveVec.x * dt * 1.2;
      if (isHomeUser) this.updateSetPiecePartnerMovement(dt);
    } else {
      this.aiSetPieceTimer -= dt;
      if (this.acePlayerLock && this.controlledPlayer && this.setPieceTeam === 'HOME') {
        const mv = this.controls.moveVec;
        if (mv.lengthSq() > 0.02) {
          this.controlledPlayer.velocity.set(mv.x * 7.8, 0, mv.y * 7.8);
        } else {
          this.controlledPlayer.velocity.multiplyScalar(0.75);
        }
        this.controlledPlayer.update(dt, this.controls.isSprinting);
      }
    }

    if (this.setPieceKicker) {
      this.setPieceKicker.facingAngle = this.setPieceAimYaw;
      this.setPieceKicker.bodyGroup.rotation.y = this.setPieceAimYaw;
    }

    const shouldThrow =
      (isUser && (activeCtrl.triggerPass || activeCtrl.triggerShootWithPower !== null || activeCtrl.triggerThrough)) ||
      (!isUser && this.aiSetPieceTimer <= 0);

    if (shouldThrow && this.setPieceKicker) {
      activeCtrl.triggerPass = false;
      activeCtrl.triggerShootWithPower = null;
      activeCtrl.triggerThrough = false;
      this.setPieceKicker.isThrowInTaker = false;

      const dir = new THREE.Vector3(Math.sin(this.setPieceAimYaw), 0, Math.cos(this.setPieceAimYaw)).normalize();
      const mate =
        this.acePlayerLock && this.setPieceTeam === 'HOME' && this.controlledPlayer
          ? this.controlledPlayer
          : this.findBestTeammateForPass(this.setPieceKicker, dir, false);
      const throwDir = mate ? mate.position.clone().sub(this.setPieceKicker.position).normalize() : dir;

      this.ball.position.set(this.setPieceKicker.position.x, 1.4, this.setPieceKicker.position.z);
      this.ball.kick(throwDir, 15.5, 2.8, 0, this.setPieceKicker.id, this.setPieceTeam);
      this.audio.playKick(0.45);
      if (mate && isHomeUser) this.setControlledPlayer(mate);
      else if (mate && isAwayUser) this.setControlledPlayer2(mate);
      this.matchState = 'PLAYING';
    }
  }

  private updateFreeKickSetup(dt: number): void {
    const isHomeKicker =
      this.setPieceTeam === 'HOME' &&
      this.userRole === 'PLAYER' &&
      !(this.acePlayerLock && this.setPieceKicker !== this.controlledPlayer);
    const isAwayKicker = this.setPieceTeam === 'AWAY' && this.isVersus2P;
    const isUserKicker = isHomeKicker || isAwayKicker;
    const activeCtrl = isAwayKicker ? this.controls.p2 : this.controls;
    const goalX = this.setPieceTeam === 'HOME' ? Stadium.HALF_LENGTH : -Stadium.HALF_LENGTH;

    // Goalkeeper Defensive Wall Lateral Adjustment before opponent's Free Kick!
    if (
      this.setPieceTeam === 'AWAY' &&
      this.matchState === 'FREE_KICK_SETUP' &&
      (this.userRole === 'GOALKEEPER' || this.isAsymGkCoop)
    ) {
      const gkMoveX = this.isAsymGkCoop ? this.controls.p2.moveVec.x : this.controls.moveVec.x;
      if (Math.abs(gkMoveX) > 0.1) {
        const toGoal = new THREE.Vector3(goalX - this.ball.position.x, 0, -this.ball.position.z).normalize();
        const wallPerp = new THREE.Vector3(-toGoal.z, 0, toGoal.x);
        const shiftDelta = gkMoveX * dt * 4.5;
        for (const hp of this.homePlayers) {
          if (hp.inDefensiveWall) {
            hp.position.x = THREE.MathUtils.clamp(hp.position.x + wallPerp.x * shiftDelta, -47, 47);
            hp.position.z = THREE.MathUtils.clamp(hp.position.z + wallPerp.z * shiftDelta, -26, 26);
            hp.group.position.copy(hp.position);
          }
        }
      }
    }

    // Referee Set-Piece Management: Move, Spray 9.15m Foam (E), and Blow Permission Whistle (Space/J)!
    if (this.userRole === 'REFEREE') {
      this.referee.updateUserControl(
        dt,
        this.controls.moveVec,
        this.controls.isSprinting,
        this.ball.position,
        this.cameraMode
      );
      this.refSetPieceWaitElapsed += dt;

      if (this.controls.triggerRefSpecial) {
        this.controls.triggerRefSpecial = false;
        if (!this.refSprayApplied && this.matchState === 'FREE_KICK_SETUP') {
          this.refSprayApplied = true;
          const toGoal = new THREE.Vector3(goalX - this.ball.position.x, 0, -this.ball.position.z).normalize();
          const wallCenter = new THREE.Vector3(
            this.ball.position.x + toGoal.x * 9.5,
            0,
            this.ball.position.z + toGoal.z * 9.5
          );
          const wallPerp = new THREE.Vector3(-toGoal.z, 0, toGoal.x);
          this.stadium.showVanishingSpray(this.ball.position, wallCenter, Math.atan2(wallPerp.z, wallPerp.x));
          this.referee.triggerSprayVisual();
          this.adjustRefRating(0.2, true, '💨 프리킥 9.15m 배니싱 스프레이 마킹');
          this.showBanner('💨 배니싱 스프레이 마킹 완료! (+0.2)', '9.15m 수비벽 라인이 표시되었습니다! 이제 Space/J로 진행 휘슬을 부세요!', 'banner-clean', 2.0);
        }
      }
      this.controls.triggerRefYellow = false;
      this.controls.triggerRefRed = false;
      if (this.controls.triggerRefWhistle) {
        this.controls.triggerRefWhistle = false;
        this.refSetPieceWhistleGranted = true;
        this.aiSetPieceTimer = Math.min(this.aiSetPieceTimer, 0.35);
        this.audio.playWhistle('short');
        this.referee.triggerWhistleVisual();
        this.commentary.announce('주심의 휘슬이 울렸습니다! 키커가 프리킥을 준비합니다!', 'normal');
      }
      if (this.refSetPieceWaitElapsed > 8.0) {
        this.refSetPieceWhistleGranted = true;
      }
    }

    if (isUserKicker) {
      this.setPieceAimYaw -= activeCtrl.moveVec.x * dt * 0.65;
      if (Math.abs(activeCtrl.moveVec.y) > 0.1) {
        this.controls.setPieceElevation = THREE.MathUtils.clamp(
          this.controls.setPieceElevation - activeCtrl.moveVec.y * dt * 0.6,
          0.25,
          1.0
        );
      }
      if (isHomeKicker) this.updateSetPiecePartnerMovement(dt);
    } else if (this.userRole !== 'REFEREE' || this.refSetPieceWhistleGranted) {
      this.aiSetPieceTimer -= dt;
      if (this.acePlayerLock && this.controlledPlayer && this.setPieceTeam === 'HOME') {
        const mv = this.controls.moveVec;
        if (mv.lengthSq() > 0.02) {
          this.controlledPlayer.velocity.set(mv.x * 7.8, 0, mv.y * 7.8);
        } else {
          this.controlledPlayer.velocity.multiplyScalar(0.75);
        }
        this.controlledPlayer.update(dt, this.controls.isSprinting);
      }
    }

    const dir = new THREE.Vector3(Math.sin(this.setPieceAimYaw), 0, Math.cos(this.setPieceAimYaw)).normalize();
    const previewPower = activeCtrl.isChargingShot ? activeCtrl.shotPower : 0.72;
    const speed = 22.0 + previewPower * 10.5;
    const loft = 4.2 + this.controls.setPieceElevation * 5.8;
    const spin = this.controls.setPieceSpin * 1.45;

    if (this.setPieceKicker) {
      this.setPieceKicker.position.set(
        this.ball.position.x - dir.x * 1.65,
        0,
        this.ball.position.z - dir.z * 1.65
      );
      this.setPieceKicker.facingAngle = this.setPieceAimYaw;
      this.setPieceKicker.group.position.copy(this.setPieceKicker.position);
      this.setPieceKicker.bodyGroup.rotation.y = this.setPieceAimYaw;
    }

    this.ball.updateTrajectoryGuide(this.ball.position, dir, speed, loft, spin, isUserKicker);

    // 1) High Pass / Lofted Cross into the Box (for Corner Kicks & Free Kicks -> Header Opportunity!)
    const userHighCross =
      isUserKicker &&
      this.gameMode !== 'FREE_KICK_CHALLENGE' &&
      (activeCtrl.triggerThrough || (isHomeKicker && this.isCoopActive && this.controls.p2.triggerThrough));
    const aiCornerCross =
      !isUserKicker && this.aiSetPieceTimer <= 0 && this.matchState === 'CORNER_KICK_SETUP';

    if ((userHighCross || aiCornerCross) && this.setPieceKicker) {
      this.controls.triggerThrough = false;
      this.controls.p2.triggerThrough = false;

      const mate =
        this.acePlayerLock && this.setPieceTeam === 'HOME' && this.controlledPlayer
          ? this.controlledPlayer
          : this.findBestTeammateForPass(this.setPieceKicker, dir, 'LOFTED');
      const boxDefaultX = this.setPieceTeam === 'HOME' ? 43.2 : -43.2;
      const targetSpot = mate
        ? new THREE.Vector3(
            THREE.MathUtils.clamp(mate.position.x + (this.setPieceTeam === 'HOME' ? 1.5 : -1.5), -47, 47),
            0,
            THREE.MathUtils.clamp(mate.position.z, -12, 12)
          )
        : new THREE.Vector3(boxDefaultX, 0, 0);

      const toSpot = targetSpot.clone().sub(this.ball.position).setY(0);
      const dist = Math.max(8, toSpot.length());
      const crossDir = toSpot.normalize();
      const crossLoft = THREE.MathUtils.clamp(10.6 + dist * 0.11, 11.2, 14.2);
      const g = 21.5;
      const tStrike = (crossLoft + Math.sqrt(Math.max(4, crossLoft * crossLoft - 2 * g * 1.25))) / g;
      const crossSpd = THREE.MathUtils.clamp(
        dist / (tStrike * 0.92 * this.ball.getConfig().speedFactor),
        10.5,
        25.0
      );
      const crossSpin = this.controls.setPieceSpin * 0.85;

      this.setPieceKicker.kickAnimTimer = 0.3;
      this.ball.updateTrajectoryGuide(this.ball.position, dir, 0, 0, 0, false);
      this.ball.kick(crossDir, crossSpd, crossLoft, crossSpin, this.setPieceKicker.id, this.setPieceTeam, 'LOFTED');
      this.ball.spawnImpactBurst(this.ball.position, 0xfbbf24, 1.5);
      this.stadium.spawnParticles(this.ball.position, 'LOFT', 14);
      this.audio.playLoftedPass();

      if (isHomeKicker && mate) {
        this.setControlledPlayer(mate);
      } else if (isAwayKicker && mate) {
        this.setControlledPlayer2(mate);
      }
      this.commentary.announce(
        `${this.setPieceKicker.starName} 골문 앞으로 자로 잰 듯한 높은 크로스!! 헤딩 찬스입니다!`,
        'high'
      );
      this.hideSetPiecePanel();
      this.matchState = 'PLAYING';
      return;
    }

    // 2) Direct Set-Piece Shot (Curved / Knuckle / Chip)
    const coopPartnerShot =
      isHomeKicker &&
      this.isCoopActive &&
      (this.controls.p2.triggerShootWithPower !== null || this.controls.p2.triggerSkillOrTactics);
    const shouldFireShot =
      (isUserKicker &&
        (activeCtrl.triggerShootWithPower !== null ||
          (this.gameMode === 'FREE_KICK_CHALLENGE' && activeCtrl.triggerThrough) ||
          activeCtrl.triggerSkillOrTactics ||
          coopPartnerShot)) ||
      (!isUserKicker && this.aiSetPieceTimer <= 0);

    if (shouldFireShot) {
      const power = activeCtrl.triggerShootWithPower ?? (isHomeKicker && this.isCoopActive ? this.controls.p2.triggerShootWithPower : null) ?? 0.78;
      const isKnuckle =
        activeCtrl.triggerThrough ||
        Math.abs(this.controls.setPieceSpin) < 0.18;
      const isChip = activeCtrl.triggerSkillOrTactics || (isHomeKicker && this.isCoopActive && this.controls.p2.triggerSkillOrTactics);
      this.controls.triggerShootWithPower = null;
      this.controls.triggerThrough = false;
      this.controls.triggerSkillOrTactics = false;
      if (isAwayKicker || this.isCoopActive) {
        this.controls.p2.triggerShootWithPower = null;
        this.controls.p2.triggerThrough = false;
        this.controls.p2.triggerSkillOrTactics = false;
      }

      const finalSpeed = isChip ? 18.5 : isKnuckle ? 29.5 : 22.5 + power * 11.5;
      const finalLoft = isChip ? 8.8 : isKnuckle ? 3.8 + this.controls.setPieceElevation * 3.2 : 4.5 + this.controls.setPieceElevation * 5.6;
      const finalSpin = isKnuckle ? 0 : this.controls.setPieceSpin * 1.55;

      if (this.setPieceKicker) {
        this.setPieceKicker.kickAnimTimer = 0.3;
      }

      for (const p of this.players) {
        if (p.inDefensiveWall) {
          p.triggerWallJump();
        }
      }

      this.ball.updateTrajectoryGuide(this.ball.position, dir, 0, 0, 0, false);
      this.ball.kick(dir, finalSpeed, finalLoft, finalSpin, this.setPieceKicker?.id || null, this.setPieceTeam, 'NONE');
      this.ball.isShot = true;
      this.ball.isKnuckleShot = isKnuckle;
      this.stadium.spawnParticles(this.ball.position, 'GRASS', 12);
      this.audio.playKick(0.95);

      if (isKnuckle) {
        this.commentary.announce(`${this.setPieceKicker?.starName || '키커'} 전광석화 같은 무회전 프리킥 강슛(KNUCKLEBALL)!!`, 'high');
        this.showBanner('🌀 KNUCKLEBALL FREE KICK!', '회전 없는 공포의 낙차 궤적 무회전 슛!', 'banner-setpiece', 2.0);
      } else {
        this.commentary.announce(`${this.setPieceKicker?.starName || '키커'} 직접 감아차기 프리킥 슛!!`, 'normal');
      }
      this.hideSetPiecePanel();
      this.stateTimer = 0;
      this.matchState = 'FREE_KICK_PLAY';
      return;
    }

    // 3) Ground Set-Piece Pass (짧은 땅볼 패스)
    const userPass = activeCtrl.triggerPass || (isHomeKicker && this.isCoopActive && this.controls.p2.triggerPass);
    if (isUserKicker && userPass && this.setPieceKicker) {
      activeCtrl.triggerPass = false;
      if (this.isCoopActive) this.controls.p2.triggerPass = false;
      const mate = this.findBestTeammateForPass(this.setPieceKicker, dir, 'GROUND');
      const passDir = mate ? mate.position.clone().sub(this.ball.position).setY(0).normalize() : dir;
      this.setPieceKicker.kickAnimTimer = 0.24;
      this.ball.updateTrajectoryGuide(this.ball.position, dir, 0, 0, 0, false);
      this.ball.kick(passDir, 19.5, 0, 0, this.setPieceKicker.id, this.setPieceTeam, 'GROUND');
      this.ball.spawnImpactBurst(this.ball.position, 0x00e5ff, 1.15);
      this.audio.playKick(0.55);
      if (mate && isHomeKicker) this.setControlledPlayer(mate);
      else if (mate && isAwayKicker) this.setControlledPlayer2(mate);
      this.hideSetPiecePanel();
      this.matchState = 'PLAYING';
    }
  }

  private updatePenaltySetup(dt: number): void {
    const isHomeKicker = this.setPieceTeam === 'HOME' && this.userRole === 'PLAYER';
    const isAwayKicker = this.setPieceTeam === 'AWAY' && this.isVersus2P;
    const isUserKicker = isHomeKicker || isAwayKicker;
    const activeCtrl = isAwayKicker ? this.controls.p2 : this.controls;
    const goalX = this.setPieceTeam === 'HOME' ? Stadium.HALF_LENGTH : -Stadium.HALF_LENGTH;

    if (this.userRole === 'REFEREE') {
      this.referee.updateUserControl(
        dt,
        this.controls.moveVec,
        this.controls.isSprinting,
        this.ball.position,
        this.cameraMode
      );
      this.refSetPieceWaitElapsed += dt;
      this.controls.triggerRefSpecial = false;
      this.controls.triggerRefYellow = false;
      this.controls.triggerRefRed = false;
      if (this.controls.triggerRefWhistle) {
        this.controls.triggerRefWhistle = false;
        this.refSetPieceWhistleGranted = true;
        this.aiSetPieceTimer = Math.min(this.aiSetPieceTimer, 0.35);
        this.audio.playWhistle('short');
        this.referee.triggerWhistleVisual();
      }
      if (this.refSetPieceWaitElapsed > 7.5) {
        this.refSetPieceWhistleGranted = true;
      }
    }

    if (isUserKicker) {
      this.setPieceAimZ = THREE.MathUtils.clamp(
        this.setPieceAimZ + activeCtrl.moveVec.x * dt * 7.5,
        -Stadium.GOAL_HALF_WIDTH + 0.65,
        Stadium.GOAL_HALF_WIDTH - 0.65
      );
      this.setPieceAimY = THREE.MathUtils.clamp(
        this.setPieceAimY - activeCtrl.moveVec.y * dt * 4.5,
        0.55,
        Stadium.GOAL_HEIGHT - 0.45
      );
    }

    // Human defending GK dive direction selection (1P HOME GK when AWAY kicks, or 2P AWAY GK when HOME kicks in 1v1 Versus, or 2P HOME GK in Asym GK Co-op!)
    if (this.setPieceTeam === 'AWAY' && this.userRole !== 'REFEREE') {
      const gkCtrl = this.isAsymGkCoop ? this.controls.p2 : this.controls;
      if (Math.abs(gkCtrl.moveVec.x) > 0.25) {
        this.userPenaltyDiveChoice = Math.sign(gkCtrl.moveVec.x);
      }
      const diveTrig = this.isAsymGkCoop ? this.controls.p2TriggerGkDive : this.controls.triggerGkDive;
      if (diveTrig) {
        if (this.isAsymGkCoop) this.controls.p2TriggerGkDive = false;
        else this.controls.triggerGkDive = false;
        if (Math.abs(gkCtrl.moveVec.x) > 0.15) {
          this.userPenaltyDiveChoice = Math.sign(gkCtrl.moveVec.x);
        }
      }
    } else if (this.setPieceTeam === 'HOME' && this.isVersus2P) {
      if (Math.abs(this.controls.p2.moveVec.x) > 0.25) {
        this.userPenaltyDiveChoice = Math.sign(this.controls.p2.moveVec.x);
      }
    }

    if (!isUserKicker && (this.userRole !== 'REFEREE' || this.refSetPieceWhistleGranted)) {
      this.aiSetPieceTimer -= dt;
    }

    const toTarget = new THREE.Vector3(
      goalX - this.ball.position.x,
      0,
      this.setPieceAimZ - this.ball.position.z
    ).normalize();
    const spin = isUserKicker ? this.controls.setPieceSpin * 1.1 : (Math.random() - 0.5) * 0.8;
    const loft = 1.6 + this.setPieceAimY * 2.35;

    this.ball.updateTrajectoryGuide(this.ball.position, toTarget, 26.5, loft, spin, isUserKicker && !this.isVersus2P);
    if (isUserKicker && !this.isVersus2P) {
      this.ball.targetReticle.position.set(goalX, this.setPieceAimY, this.setPieceAimZ);
    }

    const coopPartnerPK =
      isHomeKicker &&
      this.isCoopActive &&
      (this.controls.p2.triggerShootWithPower !== null ||
        this.controls.p2.triggerPass ||
        this.controls.p2.triggerThrough ||
        this.controls.p2.triggerSkillOrTactics);
    const shouldShootPK =
      (isUserKicker &&
        (activeCtrl.triggerShootWithPower !== null ||
          activeCtrl.triggerPass ||
          activeCtrl.triggerThrough ||
          activeCtrl.triggerSkillOrTactics ||
          coopPartnerPK)) ||
      (!isUserKicker && this.aiSetPieceTimer <= 0);

    if (shouldShootPK) {
      const power = activeCtrl.triggerShootWithPower ?? (isHomeKicker && this.isCoopActive ? this.controls.p2.triggerShootWithPower : null) ?? 0.82;
      const isKnuckle =
        activeCtrl.triggerThrough ||
        (isHomeKicker && this.isCoopActive && this.controls.p2.triggerThrough) ||
        Math.abs(this.controls.setPieceSpin) < 0.18;
      const isPanenkaChip =
        activeCtrl.triggerPass ||
        activeCtrl.triggerSkillOrTactics ||
        (isHomeKicker && this.isCoopActive && (this.controls.p2.triggerPass || this.controls.p2.triggerSkillOrTactics));

      activeCtrl.triggerShootWithPower = null;
      activeCtrl.triggerPass = false;
      activeCtrl.triggerThrough = false;
      activeCtrl.triggerSkillOrTactics = false;
      if (this.isCoopActive) {
        this.controls.p2.triggerShootWithPower = null;
        this.controls.p2.triggerPass = false;
        this.controls.p2.triggerThrough = false;
        this.controls.p2.triggerSkillOrTactics = false;
      }

      if (!isUserKicker) {
        this.setPieceAimZ = (Math.random() < 0.5 ? -1 : 1) * (2.2 + Math.random() * 2.5);
        this.setPieceAimY = 0.8 + Math.random() * 1.8;
      }

      const shotDir = new THREE.Vector3(
        goalX - this.ball.position.x,
        0,
        this.setPieceAimZ - this.ball.position.z
      ).normalize();

      const pkSpeed = isPanenkaChip ? 16.5 : isKnuckle ? 29.0 : 24.5 + power * 9.5;
      const pkLoft = isPanenkaChip ? 8.2 : isKnuckle ? 1.6 + this.setPieceAimY * 1.8 : 1.5 + this.setPieceAimY * 2.3;
      const pkSpin = isKnuckle ? 0 : spin;

      if (this.setPieceKicker) {
        this.setPieceKicker.kickAnimTimer = 0.3;
      }

      const defendingGK = (this.setPieceTeam === 'HOME' ? this.awayPlayers : this.homePlayers).find(
        (p) => p.role === 'GK'
      );
      if (defendingGK) {
        const humanControlsDefGK =
          (this.setPieceTeam === 'AWAY' && this.userRole !== 'REFEREE') ||
          (this.setPieceTeam === 'HOME' && this.isVersus2P);
        if (!humanControlsDefGK) {
          const diveAcc = DIFFICULTY_PROFILES[this.difficulty].aiGkDiveAccuracy;
          const aiDiveDir =
            Math.random() < diveAcc
              ? Math.sign(this.setPieceAimZ)
              : Math.random() < 0.5
              ? -1
              : 1;
          defendingGK.triggerGKDive(aiDiveDir);
        } else {
          defendingGK.triggerGKDive(this.userPenaltyDiveChoice);
        }
      }

      this.ball.updateTrajectoryGuide(this.ball.position, shotDir, 0, 0, 0, false);
      this.ball.kick(shotDir, pkSpeed, pkLoft, pkSpin, this.setPieceKicker?.id || null, this.setPieceTeam);
      this.ball.isShot = true;
      this.ball.isKnuckleShot = isKnuckle;
      this.audio.playKick(0.95);
      if (isPanenkaChip) {
        this.commentary.announce('아! 대담한 파넨카 칩슛을 시도합니다!!', 'high');
      } else if (isKnuckle) {
        this.commentary.announce('골키퍼를 얼어붙게 만드는 강력한 무회전 페널티킥!!', 'high');
      }
      this.hideSetPiecePanel();
      this.stateTimer = 0;
      this.matchState = 'PENALTY_PLAY';
    }
  }

  public setUserPenaltyDive(dir: -1 | 0 | 1): void {
    this.userPenaltyDiveChoice = dir;
  }

  public applySetPieceCornerPreset(corner: 'TL' | 'BL' | 'TR' | 'BR'): void {
    const goalX = this.setPieceTeam === 'HOME' ? Stadium.HALF_LENGTH : -Stadium.HALF_LENGTH;
    const targetZ =
      corner === 'TL' || corner === 'BL'
        ? -(Stadium.GOAL_HALF_WIDTH - 1.1)
        : Stadium.GOAL_HALF_WIDTH - 1.1;
    const isTop = corner === 'TL' || corner === 'TR';

    this.setPieceAimZ = targetZ;
    this.setPieceAimY = isTop ? 2.75 : 0.85;
    this.controls.setPieceElevation = isTop ? 0.82 : 0.35;

    this.setPieceAimYaw = Math.atan2(
      goalX - this.ball.position.x,
      targetZ - this.ball.position.z
    );
  }

  private updateBallPossessionAndDribbling(dt: number): void {
    this.handballCooldown = Math.max(0, this.handballCooldown - dt);

    if (this.ball.ownerId === null && this.ball.velocity.lengthSq() > 25) {
      for (const p of this.players) {
        if (p.isSentOff || p.id === this.ball.lastKickerId) continue;
        const horizDist = Math.hypot(
          p.position.x - this.ball.position.x,
          p.position.z - this.ball.position.z
        );
        const isUserGK =
          ((this.userRole === 'GOALKEEPER' && p === this.controlledPlayer) ||
            (this.isAsymGkCoop && p === this.controlledPlayer2)) &&
          p.role === 'GK';
        const saveReach = isUserGK
          ? p.diveTimer > 0
            ? 2.05
            : p.gkCatchTimer > 0
            ? 2.15
            : 1.32
          : 0.88;
        const playerTopY = isUserGK
          ? p.diveTimer > 0
            ? 2.0 + p.diveHeightLevel * 1.65
            : p.gkCatchTimer > 0
            ? 3.05
            : 2.35
          : p.jumpTimer > 0
          ? 3.1
          : p.diveTimer > 0
          ? 2.4
          : 2.15;

        if (horizDist < saveReach && this.ball.position.y < playerTopY) {
          if (p.role === 'GK' && p.gkSaveCooldown <= 0) {
            p.gkSaveCooldown = 0.55;
            if (isUserGK) {
              this.gkSavesCount++;
              this.gkSaveStreak++;
              this.career.recordSaveStreak(this.gkSaveStreak);
              this.updateRoleHUD();
              const ballSpd = this.ball.velocity.length();
              // In RAIN (wet slippery pitch), hard shots parry out unless Catch (K) is timed and shot < 24.5!
              const autoCatchSpd = this.weather === 'RAIN' ? 12.5 : 18.5;
              const manualCatchMax = this.weather === 'RAIN' ? 24.5 : 99.0;
              if ((p.gkCatchTimer > 0 && ballSpd < manualCatchMax) || ballSpd < autoCatchSpd) {
                this.ball.ownerId = p.id;
                this.ball.lastTouchTeam = p.team;
                this.ball.velocity.set(0, 0, 0);
                this.ball.isShot = false;
                this.audio.playKick(0.55);
                this.showBanner(
                  `🧤 CLEAN CATCH! (${this.gkSavesCount}선방 • ${this.gkSaveStreak}연속!)`,
                  `${p.nameLabel} 슈팅을 완벽하게 품에 안았습니다! K/L/Space로 역습 패스!`,
                  'banner-clean',
                  1.9
                );
                this.commentary.announce(`골키퍼 ${p.starName} 안정적으로 슈팅을 잡아냅니다! 환상적인 캐칭!!`, 'high');
                return;
              }
            }
            const deflectZ = p.position.z >= 0 ? 1 : -1;
            this.ball.velocity.x = -this.ball.velocity.x * 0.48;
            this.ball.velocity.z = deflectZ * 9.5;
            this.ball.velocity.y = 3.2;
            this.ball.lastTouchTeam = p.team;
            this.audio.playKick(0.75);
            this.showBanner(
              isUserGK ? `🧤 SUPER SAVE! (${this.gkSavesCount}선방 • ${this.gkSaveStreak}연속!)` : 'SUPER SAVE! 🧤',
              this.weather === 'RAIN' && isUserGK
                ? `🌧️ 수중전 미끄러운 공을 안전하게 펀칭으로 쳐냈습니다!`
                : `${p.nameLabel} 환상적인 슈퍼 세이브!`,
              'banner-clean',
              1.8
            );
            this.commentary.announce(`골키퍼 ${p.starName} 동물적인 감각으로 쳐냅니다! 슈퍼 세이브!!`, 'high');
            return;
          } else if (p.inDefensiveWall) {
            this.ball.velocity.x = -this.ball.velocity.x * 0.42;
            this.ball.velocity.y = Math.max(3.5, this.ball.velocity.y * 0.6);
            this.ball.lastTouchTeam = p.team;
            this.audio.playKick(0.6);
            this.commentary.announce('점프한 수비벽에 공이 맞고 굴절됩니다!', 'low');
            return;
          } else if (
            this.handballRule &&
            this.handballCooldown <= 0 &&
            this.gameMode !== 'GK_SAVE_CHALLENGE' &&
            this.gameMode !== 'FREE_KICK_CHALLENGE' &&
            p.team !== this.ball.lastTouchTeam &&
            this.ball.position.y >= 0.92 &&
            this.ball.position.y <= 1.76 &&
            this.ball.velocity.length() > 12.0 &&
            Math.random() < 0.24
          ) {
            // ✋ Handball Rule Incident (Chest/Arm Height Block!)
            this.handballCooldown = 13.0;
            const defSideX = p.team === 'HOME' ? -1 : 1;
            const inDefBox =
              p.position.x * defSideX > Stadium.HALF_LENGTH - Stadium.PENALTY_BOX_DEPTH &&
              Math.abs(p.position.z) < Stadium.PENALTY_BOX_HALF_WIDTH;

            if (this.userRole === 'REFEREE') {
              if (!this.pendingRefIncident) {
                const isNaturalTuckedArm = Math.random() < 0.35;
                this.ball.velocity.multiplyScalar(0.35);
                this.audio.playTackleHit(false);
                this.createPendingRefIncident({
                  kind: 'HANDBALL',
                  offenderId: p.id,
                  offenderTeam: p.team,
                  victimId: p.id,
                  position: p.position.clone(),
                  isPenaltyBox: inDefBox,
                  recommendedCard: !isNaturalTuckedArm && inDefBox ? 'YELLOW' : 'NONE',
                  advantageRecommended: isNaturalTuckedArm,
                  summaryKo: `✋ 핸드볼 의심! ${p.teamConfig.flag} ${p.starName} 상체/팔 부위에 공이 맞았습니다! ${inDefBox ? '[페널티 박스 안!]' : ''}`,
                  varClueKo: isNaturalTuckedArm
                    ? '📺 VAR 핸드볼 판독: 팔이 몸통에 자연스럽게 밀착된 상태(고의성 없음)! (권장: 👍 노파울 속행)'
                    : `📺 VAR 핸드볼 판독: 팔이 부자연스럽게 벌어져 공의 궤적을 차단! (권장: ✋ 핸드볼 반칙${inDefBox ? ' + PK + 🟨' : ''})`,
                  maxTime: 4.8
                });
              }
              return;
            } else if (Math.random() < 0.55) {
              this.commitFoul({
                offenderId: p.id,
                offenderTeam: p.team,
                victimId: p.id,
                foulPosition: p.position.clone(),
                isPenaltyBox: inDefBox,
                cardType: inDefBox ? 'YELLOW' : 'NONE',
                reasonKo: '✋ 팔이 벌어지며 공을 차단한 핸드볼 반칙!',
                severity: 0.65,
                useVarCheck: inDefBox
              });
              return;
            }
          }
        }
      }
    }

    if (this.ball.position.y < 1.65) {
      for (const p of this.players) {
        if (p.isSentOff || p.fallenTimer > 0) continue;
        if (p.id === this.ball.lastKickerId && this.ball.velocity.length() > 12) continue;

        const dist = Math.hypot(p.position.x - this.ball.position.x, p.position.z - this.ball.position.z);
        if (dist < 1.08) {
          // Check Two-Way Offside Rule when the flagged receiver touches the ball!
          if (p.id === this.pendingOffsideReceiverId) {
            this.pendingOffsideReceiverId = null;
            const offLinesman = p.team === 'HOME' ? this.northLinesman : this.southLinesman;
            const fkTeam: 'HOME' | 'AWAY' = p.team === 'HOME' ? 'AWAY' : 'HOME';
            if (this.userRole === 'REFEREE') {
              offLinesman.raiseFlag('OFFSIDE?', 3.5);
              this.stadium.showOffsideLaser(this.pendingOffsideLineX, 3.5);
              if (!this.pendingRefIncident) {
                this.createPendingRefIncident({
                  kind: 'OFFSIDE',
                  offenderId: p.id,
                  offenderTeam: p.team,
                  victimId: p.id,
                  position: p.position.clone(),
                  isPenaltyBox: false,
                  recommendedCard: 'NONE',
                  advantageRecommended: false,
                  offsideLineX: this.pendingOffsideLineX,
                  summaryKo: `🚩 부심 깃발 상승! ${p.teamConfig.flag} ${p.starName} 오프사이드 의심! 확정할까요?`,
                  varClueKo: `📺 VAR 오프사이드 라인 판독: 최종 수비수보다 명백히 앞선 오프사이드! (권장: 🚩 오프사이드 확정)`,
                  maxTime: 4.2
                });
              }
            } else {
              this.audio.playWhistle('foul');
              offLinesman.raiseFlag('OFFSIDE!', 3.0);
              this.stadium.showOffsideLaser(this.pendingOffsideLineX, 3.0);
              this.showBanner('🚩 OFFSIDE! (오프사이드 반칙)', `${p.nameLabel} 최종 수비수보다 앞서 있었습니다!`, 'banner-yellow', 2.4);
              this.commentary.announce(`아, 선심의 깃발이 올라갑니다! ${p.starName} 선수의 오프사이드가 선언됩니다!`, 'high');
              this.enterFreeKickSetup(fkTeam, p.position.clone());
              return;
            }
          }

          if (this.ball.ownerId && this.ball.ownerId !== p.id) {
            const currentOwner = this.players.find((o) => o.id === this.ball.ownerId);
            const stealRate =
              p.team === 'AWAY' ? 3.8 * DIFFICULTY_PROFILES[this.difficulty].aiStealMult : 4.2;
            if (
              currentOwner &&
              currentOwner.team !== p.team &&
              currentOwner.skillTimer <= 0 &&
              Math.random() < dt * stealRate
            ) {
              this.ball.ownerId = p.id;
              this.ball.lastTouchTeam = p.team;
              this.pendingOffsideReceiverId = null;
              this.audio.playKick(0.3);
            }
          } else if (!this.ball.ownerId) {
            // Teammates should not trap high-speed shots mid-flight (prevents knuckleball/free kick shots from turning into accidental passes!)
            if (this.ball.isShot && this.ball.velocity.length() > 11.5 && p.team === this.ball.lastTouchTeam) {
              continue;
            }
            this.ball.ownerId = p.id;
            this.ball.lastTouchTeam = p.team;
            this.pendingOffsideReceiverId = null;
            if (this.matchState === 'FREE_KICK_PLAY') {
              this.matchState = 'PLAYING';
            }
          }
        }
      }
    }

    if (this.ball.ownerId) {
      const owner = this.players.find((p) => p.id === this.ball.ownerId);
      if (owner && !owner.isSentOff && owner.fallenTimer <= 0) {
        const isOwnerSprinting =
          (owner === this.controlledPlayer && this.controls.isSprinting) ||
          (owner === this.controlledPlayer2 && this.controls.p2.isSprinting);
        const dribbleOffset = isOwnerSprinting ? 1.08 : 0.86;
        const dribbleLerp = isOwnerSprinting ? dt * 26 : dt * 18;

        const targetX = owner.position.x + Math.sin(owner.facingAngle) * dribbleOffset;
        const targetZ = owner.position.z + Math.cos(owner.facingAngle) * dribbleOffset;
        this.ball.position.x = THREE.MathUtils.lerp(this.ball.position.x, targetX, dribbleLerp);
        this.ball.position.z = THREE.MathUtils.lerp(this.ball.position.z, targetZ, dribbleLerp);
        this.ball.position.y = this.ball.radius;
        this.ball.velocity.copy(owner.velocity);

        const spd = Math.hypot(owner.velocity.x, owner.velocity.z);
        if (spd > 0.2) {
          const rollAxis = new THREE.Vector3(owner.velocity.z, 0, -owner.velocity.x).normalize();
          this.ball.mesh.rotateOnWorldAxis(rollAxis, (spd / this.ball.radius) * dt);
        }
      } else {
        this.ball.ownerId = null;
      }
    }
  }

  private checkGoalAndBoundaries(): void {
    const bx = this.ball.position.x;
    const by = this.ball.position.y;
    const bz = this.ball.position.z;

    if (Math.abs(bx) >= Stadium.HALF_LENGTH && Math.abs(bx) <= Stadium.HALF_LENGTH + Stadium.GOAL_DEPTH + 1.5) {
      if (Math.abs(bz) < Stadium.GOAL_HALF_WIDTH && by < Stadium.GOAL_HEIGHT) {
        if (Math.abs(Math.abs(bz) - Stadium.GOAL_HALF_WIDTH) < 0.28 || Math.abs(by - Stadium.GOAL_HEIGHT) < 0.25) {
          this.ball.velocity.x = -this.ball.velocity.x * 0.65;
          this.audio.playPostHit();
          this.commentary.announce('아앗! 슈팅이 골대를 강타합니다!!', 'high');
          return;
        }

        // GOAL SCORED!
        const scoringTeam: 'HOME' | 'AWAY' = bx > 0 ? 'HOME' : 'AWAY';
        if (scoringTeam === 'HOME') {
          this.homeScore++;
          if (this.gameMode !== 'GK_SAVE_CHALLENGE') {
            this.career.recordGoal();
          }
        } else {
          this.awayScore++;
          if (this.userRole === 'GOALKEEPER' || this.isAsymGkCoop) {
            this.gkSaveStreak = 0;
            this.updateRoleHUD();
          }
        }

        const scorer = this.players.find((p) => p.id === this.ball.lastKickerId);
        const scorerName = scorer ? `${scorer.teamConfig.flag} ${scorer.nameLabel}` : scoringTeam;

        // Pick a realistic Goal Scorer Celebration (Knee Slide, Crossbar Hang, Siuuu Jump, Airplane Slide, Backflip)
        const goalX = scoringTeam === 'HOME' ? Stadium.HALF_LENGTH : -Stadium.HALF_LENGTH;
        const celebrationPool: GoalCelebrationType[] = [
          'KNEE_SLIDE',
          'GOALPOST_HANG',
          'SIUUU_JUMP',
          'AIRPLANE_SLIDE',
          'BACKFLIP'
        ];
        let celebType = celebrationPool[this.celebrationCounter % celebrationPool.length];
        this.celebrationCounter++;

        // Only hang on the goalpost if close enough to reach the crossbar naturally
        if (celebType === 'GOALPOST_HANG' && scorer && Math.abs(scorer.position.x - goalX) > 26) {
          celebType = 'KNEE_SLIDE';
        }

        const celebLabels: Record<GoalCelebrationType, string> = {
          KNEE_SLIDE: '🔥 무릎 꿇고 슬라이딩 세리머니!',
          GOALPOST_HANG: '🥅 골대 크로스바 매달리기 세리머니!',
          SIUUU_JUMP: '⚡ 호우(SIUUU) 점프 턴 세리머니!',
          AIRPLANE_SLIDE: '✈️ 비행기 질주 & 무릎 슬라이딩!',
          BACKFLIP: '🤸 공중 백플립 아크로바틱 세리머니!',
          TEAMMATE_CHEER: '🙌 동료들과 함께 환호!'
        };

        this.celebratingScorer = scorer || null;
        if (scorer) {
          let celebTarget: THREE.Vector3 | null = null;
          if (celebType === 'GOALPOST_HANG') {
            celebTarget = new THREE.Vector3(
              scoringTeam === 'HOME' ? Stadium.HALF_LENGTH - 0.14 : -Stadium.HALF_LENGTH + 0.14,
              0,
              THREE.MathUtils.clamp(scorer.position.z, -Stadium.GOAL_HALF_WIDTH + 1.1, Stadium.GOAL_HALF_WIDTH - 1.1)
            );
          } else {
            // Aim knee slide / airplane run out toward the corner flag / sideline for clear camera framing
            const dirX = scoringTeam === 'HOME' ? -0.45 : 0.45;
            const dirZ = scorer.position.z >= 0 ? 0.88 : -0.88;
            scorer.facingAngle = Math.atan2(dirX, dirZ);
          }

          scorer.triggerGoalCelebration(3.2, celebType, celebTarget);

          // Summon up to 3 nearby teammates to run in and celebrate with the scorer!
          const teamRoster = scoringTeam === 'HOME' ? this.homePlayers : this.awayPlayers;
          const nearbyMates = teamRoster
            .filter((m) => m !== scorer && !m.isSentOff && m.role !== 'GK')
            .sort((a, b) => a.position.distanceTo(scorer.position) - b.position.distanceTo(scorer.position))
            .slice(0, 3);
          nearbyMates.forEach((mate, idx) => {
            const offsetTarget = (celebTarget || scorer.position)
              .clone()
              .add(new THREE.Vector3((idx - 1) * 1.8, 0, scoringTeam === 'HOME' ? -2.2 : 2.2));
            mate.triggerGoalCelebration(3.2, 'TEAMMATE_CHEER', offsetTarget);
          });
        }

        const wasHeaderGoal = this.ball.isHeaderShot;
        this.matchState = 'GOAL_CELEBRATION';
        this.stateTimer = 3.2;
        this.ball.velocity.multiplyScalar(0.25);
        this.stadium.triggerGoalCrowdCelebration(goalX);
        this.audio.playGoalCheer();
        this.audio.playWhistle('long');

        this.showBanner(
          wasHeaderGoal
            ? `💥 HEADER GOAL!! (${this.homeScore} - ${this.awayScore})`
            : `⚽ GOAL!! (${this.homeScore} - ${this.awayScore})`,
          `${scorerName}${wasHeaderGoal ? ' [환상적인 헤딩 득점!]' : ''} — ${celebLabels[celebType]}`,
          'banner-goal',
          3.1
        );
        this.commentary.announce(
          wasHeaderGoal
            ? `원더골입니다!! ${scorer?.starName || ''} 선수의 그림 같은 헤딩 골이 골망을 뒤흔듭니다!!`
            : `골인!! ${scorer?.starName || ''} 선수 득점 후 ${celebLabels[celebType]} 경기장이 열광합니다!`,
          'high'
        );
        this.updateScoreboardHUD();
        return;
      }
    }

    // Out of bounds checks (only in open play)
    if (this.matchState === 'PLAYING' || this.matchState === 'FREE_KICK_PLAY') {
      // Sideline Throw-in
      if (Math.abs(bz) > Stadium.HALF_WIDTH + 0.55) {
        const throwTeam: 'HOME' | 'AWAY' = this.ball.lastTouchTeam === 'HOME' ? 'AWAY' : 'HOME';
        this.audio.playWhistle('short');
        this.enterThrowInSetup(throwTeam, bx, bz);
        return;
      }

      // Goal-line Corner Kick vs Bounce
      if (Math.abs(bx) > Stadium.HALF_LENGTH + 0.55 && (Math.abs(bz) >= Stadium.GOAL_HALF_WIDTH || by >= Stadium.GOAL_HEIGHT)) {
        if (bx > 0 && this.ball.lastTouchTeam === 'AWAY') {
          this.audio.playWhistle('short');
          this.enterCornerKickSetup('HOME', bz);
          return;
        } else if (bx < 0 && this.ball.lastTouchTeam === 'HOME') {
          this.audio.playWhistle('short');
          this.enterCornerKickSetup('AWAY', bz);
          return;
        }
        this.ball.position.x = Math.sign(bx) * (Stadium.HALF_LENGTH - 0.8);
        this.ball.velocity.x = -this.ball.velocity.x * 0.5;
      }
    }
  }

  private updateCamera(dt: number): void {
    if (this.matchState === 'GOAL_CELEBRATION' && this.celebratingScorer) {
      const sp = this.celebratingScorer.position;
      const sideSign = sp.x >= 0 ? -1 : 1;
      const zSign = sp.z >= 0 ? -1 : 1;
      this.camPosTarget.set(
        THREE.MathUtils.clamp(sp.x + sideSign * 8.5, -56, 56),
        3.9,
        THREE.MathUtils.clamp(sp.z + zSign * 7.5, -36, 36)
      );
      this.camLookTarget.set(sp.x, 1.55, sp.z);
    } else if (this.matchState === 'REPLAY_PLAYBACK') {
      // Dramatic Reverse Goal-Line Slow-Mo Replay Camera!
      const goalSide = this.ball.position.x >= 0 ? 1 : -1;
      this.camPosTarget.set(goalSide * (Stadium.HALF_LENGTH + 6.5), 4.5, 9.5);
      this.camLookTarget.set(this.ball.position.x, 1.4, this.ball.position.z);
    } else if (this.matchState === 'TROPHY_CELEBRATION') {
      const t = performance.now() * 0.0008;
      this.camPosTarget.set(Math.cos(t) * 14, 5.5, Math.sin(t) * 14);
      this.camLookTarget.set(0, 1.8, 0);
    } else if (this.matchState === 'VAR_REVIEW') {
      this.camPosTarget.set(this.referee.position.x, 3.2, this.referee.position.z + 5.5);
      this.camLookTarget.set(this.referee.position.x, 1.8, this.referee.position.z);
    } else if (this.matchState === 'REF_VAR_DECISION') {
      const focus = this.pendingRefIncident?.position || this.ball.position;
      if (this.varCameraAngle === 'GOAL_LINE') {
        const goalSign = focus.x >= 0 ? 1 : -1;
        this.camPosTarget.set(
          goalSign * (Stadium.HALF_LENGTH + 4.2),
          3.6,
          THREE.MathUtils.clamp(focus.z * 0.65, -14, 14)
        );
      } else if (this.varCameraAngle === 'OVERHEAD') {
        this.camPosTarget.set(
          THREE.MathUtils.clamp(focus.x, -50, 50),
          19.5,
          THREE.MathUtils.clamp(focus.z + 1.8, -32, 32)
        );
      } else {
        this.camPosTarget.set(
          THREE.MathUtils.clamp(focus.x - 5.5, -54, 54),
          6.4,
          THREE.MathUtils.clamp(focus.z + 11.5, -36, 36)
        );
      }
      this.camLookTarget.set(focus.x, 1.2, focus.z);
    } else if (this.matchState === 'FOUL_CINEMATIC' && this.activeFoul) {
      const focus = this.activeFoul.foulPosition;
      this.camPosTarget.set(focus.x - 4.5, 6.2, focus.z + 10.5);
      this.camLookTarget.set(
        (focus.x + this.referee.position.x) * 0.5,
        1.5,
        (focus.z + this.referee.position.z) * 0.5
      );
    } else if (
      (this.matchState === 'FREE_KICK_SETUP' || this.matchState === 'CORNER_KICK_SETUP') &&
      !(this.userRole === 'GOALKEEPER' && this.setPieceTeam === 'AWAY' && this.cameraMode === 'GK_BEHIND')
    ) {
      const dir = new THREE.Vector3(Math.sin(this.setPieceAimYaw), 0, Math.cos(this.setPieceAimYaw));
      this.camPosTarget.set(
        this.ball.position.x - dir.x * 8.2,
        3.9,
        this.ball.position.z - dir.z * 8.2
      );
      const goalX = this.setPieceTeam === 'HOME' ? Stadium.HALF_LENGTH : -Stadium.HALF_LENGTH;
      this.camLookTarget.set(goalX, 2.2, 0);
    } else if (
      (this.matchState === 'PENALTY_SETUP' || this.matchState === 'PENALTY_PLAY') &&
      !(this.userRole === 'GOALKEEPER' && this.setPieceTeam === 'AWAY' && this.cameraMode === 'GK_BEHIND')
    ) {
      const dirX = this.setPieceTeam === 'HOME' ? 1 : -1;
      this.camPosTarget.set(this.ball.position.x - dirX * 9.2, 3.6, 0);
      this.camLookTarget.set(this.ball.position.x + dirX * 12, 1.8, this.setPieceAimZ * 0.35);
    } else if (this.cameraMode === 'GK_BEHIND') {
      // Unobstructed elevated Pro-Clubs Goalkeeper Camera (sits cleanly ABOVE the 3.45m crossbar + goal cutaway)
      const gk = this.getHomeGoalkeeper();
      const gkX = gk ? gk.position.x : -Stadium.HALF_LENGTH + 1.4;
      const gkZ = gk ? gk.position.z : 0;
      const ballProgress = THREE.MathUtils.clamp((this.ball.position.x + 28) / 48, 0, 1);
      const camY = THREE.MathUtils.lerp(4.95, 7.15, ballProgress);
      const camX = THREE.MathUtils.clamp(
        Math.min(gkX - 4.9, -Stadium.HALF_LENGTH - 3.6 - ballProgress * 2.1),
        -Stadium.HALF_LENGTH - 6.2,
        -Stadium.HALF_LENGTH - 3.4
      );
      const camZ = THREE.MathUtils.clamp(gkZ * 0.65 + this.ball.position.z * 0.08, -6.2, 6.2);
      this.camPosTarget.set(camX, camY, camZ);
      this.camLookTarget.set(
        Math.max(gkX + 10.5, this.ball.position.x * 0.82 + gkX * 0.18),
        THREE.MathUtils.lerp(1.05, 1.55, ballProgress),
        THREE.MathUtils.clamp(this.ball.position.z * 0.72, -24, 24)
      );
    } else if (this.cameraMode === 'REF_FOLLOW') {
      const rp = this.referee.position;
      const toBall = new THREE.Vector3(this.ball.position.x - rp.x, 0, this.ball.position.z - rp.z);
      if (toBall.lengthSq() > 0.1) toBall.normalize();
      else toBall.set(0, 0, -1);
      this.camPosTarget.set(
        THREE.MathUtils.clamp(rp.x - toBall.x * 8.5, -56, 56),
        4.6,
        THREE.MathUtils.clamp(rp.z - toBall.z * 8.5, -37, 37)
      );
      this.camLookTarget.set(
        rp.x * 0.35 + this.ball.position.x * 0.65,
        1.35,
        rp.z * 0.35 + this.ball.position.z * 0.65
      );
    } else if (this.cameraMode === 'THIRD_PERSON') {
      const targetPlayer =
        this.net.role === 'GUEST' && this.controlledPlayer2
          ? this.controlledPlayer2
          : this.controlledPlayer;
      if (targetPlayer) {
        const p = targetPlayer.position;
        this.camPosTarget.set(p.x - 14, 9.5, p.z * 0.75);
        this.camLookTarget.set(this.ball.position.x + 8, 1.2, this.ball.position.z);
      }
    } else if (this.cameraMode === 'WIDE') {
      this.camPosTarget.set(this.ball.position.x * 0.35, 38, 52);
      this.camLookTarget.set(this.ball.position.x * 0.45, 0, this.ball.position.z * 0.35);
    } else {
      let bx = this.ball.position.x;
      let bz = this.ball.position.z;
      let zoomHeight = 23.5;
      let zoomDist = 34.5;
      if (
        (this.coopMode === 'LOCAL_COOP' || this.coopMode === 'LOCAL_VS' || this.coopMode === 'LOCAL_GK_COOP') &&
        this.controlledPlayer &&
        this.controlledPlayer2
      ) {
        const midX = (this.controlledPlayer.position.x + this.controlledPlayer2.position.x) * 0.5;
        const midZ = (this.controlledPlayer.position.z + this.controlledPlayer2.position.z) * 0.5;
        bx = bx * 0.7 + midX * 0.3;
        bz = bz * 0.7 + midZ * 0.3;
        const spread = this.controlledPlayer.position.distanceTo(this.controlledPlayer2.position);
        if (spread > 18) {
          const extra = Math.min(7.5, (spread - 18) * 0.25);
          zoomHeight += extra * 0.85;
          zoomDist += extra;
        }
      }
      this.camPosTarget.set(bx * 0.68, zoomHeight, zoomDist + bz * 0.42);
      this.camLookTarget.set(bx * 0.78, 0.8, bz * 0.52);
    }

    this.camera.position.lerp(this.camPosTarget, Math.min(1, dt * 6.5));
    this.currentCamLook.lerp(this.camLookTarget, Math.min(1, dt * 8.5));
    this.camera.lookAt(this.currentCamLook);

    // Dynamically fade HOME goal net, rear supports & crossbar whenever camera is behind/looking through the goal
    const isGkViewActive =
      this.cameraMode === 'GK_BEHIND' &&
      this.matchState !== 'GOAL_CELEBRATION' &&
      this.matchState !== 'REPLAY_PLAYBACK' &&
      this.matchState !== 'TROPHY_CELEBRATION' &&
      this.matchState !== 'FOUL_CINEMATIC' &&
      this.matchState !== 'VAR_REVIEW';
    this.stadium.updateHomeGoalVisibility(this.camera.position, dt, isGkViewActive);
  }

  public cycleCameraMode(): CameraMode {
    if (this.userRole === 'GOALKEEPER') {
      if (this.cameraMode === 'GK_BEHIND') this.cameraMode = 'BROADCAST';
      else if (this.cameraMode === 'BROADCAST') this.cameraMode = 'WIDE';
      else this.cameraMode = 'GK_BEHIND';
      this.updateRoleHUD();
      return this.cameraMode;
    }
    if (this.userRole === 'REFEREE') {
      if (this.cameraMode === 'BROADCAST') this.cameraMode = 'REF_FOLLOW';
      else if (this.cameraMode === 'REF_FOLLOW') this.cameraMode = 'WIDE';
      else this.cameraMode = 'BROADCAST';
      this.updateRoleHUD();
      return this.cameraMode;
    }
    if (this.cameraMode === 'BROADCAST') this.cameraMode = 'THIRD_PERSON';
    else if (this.cameraMode === 'THIRD_PERSON') this.cameraMode = 'WIDE';
    else this.cameraMode = 'BROADCAST';
    this.updateRoleHUD();
    return this.cameraMode;
  }

  private renderRadarMinimap(): void {
    const ctx = this.radarCtx;
    const w = this.radarCanvas.width;
    const h = this.radarCanvas.height;

    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = 'rgba(15, 42, 28, 0.62)';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.38)';
    ctx.lineWidth = 1;
    ctx.strokeRect(3, 3, w - 6, h - 6);

    ctx.beginPath();
    ctx.moveTo(w / 2, 3);
    ctx.lineTo(w / 2, h - 3);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 7.5, 0, Math.PI * 2);
    ctx.stroke();

    const mapX = (x: number) => ((x + Stadium.HALF_LENGTH) / (Stadium.HALF_LENGTH * 2)) * (w - 6) + 3;
    const mapZ = (z: number) => ((z + Stadium.HALF_WIDTH) / (Stadium.HALF_WIDTH * 2)) * (h - 6) + 3;

    // Draw Two-Way Offside Lines on Radar
    const offX = mapX(this.northLinesman.offsideLineX);
    const southOffX = mapX(this.southLinesman.offsideLineX);
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.32)';
    ctx.setLineDash([2, 2]);
    ctx.beginPath();
    ctx.moveTo(offX, 3);
    ctx.lineTo(offX, h - 3);
    ctx.moveTo(southOffX, 3);
    ctx.lineTo(southOffX, h - 3);
    ctx.stroke();
    ctx.setLineDash([]);

    for (const p of this.players) {
      if (p.isSentOff) continue;
      const px = mapX(p.position.x);
      const pz = mapZ(p.position.z);

      ctx.beginPath();
      ctx.arc(px, pz, p.controllerSlot !== 'NONE' ? 3.4 : 2.3, 0, Math.PI * 2);
      ctx.fillStyle = p.team === 'HOME' ? this.homeTeam.uiHex : this.awayTeam.uiHex;
      ctx.fill();

      if (p.controllerSlot === 'P1') {
        ctx.strokeStyle = '#00e5ff';
        ctx.lineWidth = 1.4;
        ctx.stroke();
      } else if (p.controllerSlot === 'P2') {
        ctx.strokeStyle = p.team === 'AWAY' ? '#ff4081' : '#00e676';
        ctx.lineWidth = 1.4;
        ctx.stroke();
      } else if (p.yellowCards > 0) {
        ctx.strokeStyle = '#ffea00';
        ctx.lineWidth = 1.1;
        ctx.stroke();
      }
    }

    // Draw Referee on Radar
    const rx = mapX(this.referee.position.x);
    const rz = mapZ(this.referee.position.z);
    ctx.fillStyle = '#d4ff00';
    ctx.fillRect(rx - 2, rz - 2, 4, 4);

    // Draw North & South Assistant Referees (Linesmen) on Radar
    ctx.fillStyle = '#ff9100';
    ctx.fillRect(mapX(this.northLinesman.position.x) - 2, 1, 4, 3);
    ctx.fillRect(mapX(this.southLinesman.position.x) - 2, h - 4, 4, 3);

    // Draw World Cup Ball
    const bx = mapX(this.ball.position.x);
    const bz = mapZ(this.ball.position.z);
    ctx.beginPath();
    ctx.arc(bx, bz, 2.7, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  private showSetPiecePanel(isUserAttacking: boolean, mode: 'FREE_KICK' | 'PENALTY_KICK'): void {
    const panel = document.getElementById('setpiece-panel');
    const pkDivePanel = document.getElementById('pk-dive-panel');
    const titleEl = document.getElementById('setpiece-panel-title');

    if (isUserAttacking) {
      if (panel) panel.classList.remove('hidden');
      if (pkDivePanel) pkDivePanel.classList.add('hidden');
      if (titleEl) {
        titleEl.textContent =
          mode === 'FREE_KICK'
            ? '🎯 세트피스 궤적 & 감아차기 설정 (조이스틱으로 방향 조준)'
            : '🥅 페널티킥 코너 조준 (조이스틱/코너 버튼으로 타겟 이동 후 슛!)';
      }
    } else {
      if (panel) panel.classList.add('hidden');
      if (pkDivePanel && mode === 'PENALTY_KICK') {
        pkDivePanel.classList.remove('hidden');
      }
    }
  }

  private hideSetPiecePanel(): void {
    document.getElementById('setpiece-panel')?.classList.add('hidden');
    document.getElementById('pk-dive-panel')?.classList.add('hidden');
  }

  public showBanner(
    title: string,
    subtitle: string,
    styleClass: string,
    durationSec: number,
    fromNetwork: boolean = false
  ): void {
    const banner = document.getElementById('broadcast-banner');
    const titleEl = document.getElementById('banner-title');
    const subEl = document.getElementById('banner-sub');
    if (!banner || !titleEl || !subEl) return;

    banner.className = `broadcast-banner ${styleClass}`;
    titleEl.textContent = title;
    subEl.textContent = subtitle;

    window.clearTimeout((banner as unknown as { _hideTimer?: number })._hideTimer);
    (banner as unknown as { _hideTimer?: number })._hideTimer = window.setTimeout(() => {
      banner.classList.add('hidden');
    }, durationSec * 1000);

    if (!fromNetwork && this.net.role === 'HOST' && this.net.isConnected) {
      this.net.send({
        t: 'banner',
        title,
        sub: subtitle,
        cls: styleClass,
        dur: durationSec
      });
    }
  }

  private broadcastNetworkSnapshot(dt: number): void {
    this.netSnapTimer += dt;
    if (this.netSnapTimer < 0.033) return; // ~30Hz snapshot broadcast
    this.netSnapTimer = 0;

    const snap: CoopStateSnapshot = {
      state: this.matchState,
      half: this.half,
      clock: Number(this.matchClockSec.toFixed(2)),
      hScore: this.homeScore,
      aScore: this.awayScore,
      hYC: this.homeYellows,
      aYC: this.awayYellows,
      hRC: this.homeReds,
      aRC: this.awayReds,
      stance: this.tacticalStance,
      diff: this.difficulty,
      weather: this.weather,
      ballId: this.ball.currentBallId,
      bx: Number(this.ball.position.x.toFixed(2)),
      by: Number(this.ball.position.y.toFixed(2)),
      bz: Number(this.ball.position.z.toFixed(2)),
      bvx: Number(this.ball.velocity.x.toFixed(2)),
      bvy: Number(this.ball.velocity.y.toFixed(2)),
      bvz: Number(this.ball.velocity.z.toFixed(2)),
      ownerId: this.ball.ownerId,
      refX: Number(this.referee.position.x.toFixed(2)),
      refZ: Number(this.referee.position.z.toFixed(2)),
      refF: Number(this.referee.facingAngle.toFixed(2)),
      players: this.players.map((p) => ({
        id: p.id,
        x: Number(p.position.x.toFixed(2)),
        y: Number(p.position.y.toFixed(2)),
        z: Number(p.position.z.toFixed(2)),
        vx: Number(p.velocity.x.toFixed(2)),
        vz: Number(p.velocity.z.toFixed(2)),
        facing: Number(p.facingAngle.toFixed(2)),
        slot: p.controllerSlot,
        stam: Math.round(p.stamina),
        yc: p.yellowCards,
        rc: p.redCard,
        sentOff: p.isSentOff,
        kickT: Number(p.kickAnimTimer.toFixed(2)),
        slideT: Number(p.slideTimer.toFixed(2)),
        fallT: Number(p.fallenTimer.toFixed(2)),
        diveT: Number(p.diveTimer.toFixed(2)),
        diveZ: p.diveDirZ,
        skillT: Number(p.skillTimer.toFixed(2)),
        celebT: Number(p.celebrationTimer.toFixed(2)),
        headT: Number(p.headerTimer.toFixed(2)),
        headType: p.headerType,
        num: p.shirtNumber,
        name: p.starName
      }))
    };

    this.net.send({ t: 'snap', snap });
  }

  private applyNetworkSnapshot(snap: CoopStateSnapshot): void {
    this.matchState = snap.state;
    this.half = snap.half;
    this.matchClockSec = snap.clock;

    const scoreChanged =
      this.homeScore !== snap.hScore ||
      this.awayScore !== snap.aScore ||
      this.homeYellows !== snap.hYC ||
      this.awayYellows !== snap.aYC ||
      this.homeReds !== snap.hRC ||
      this.awayReds !== snap.aRC;

    this.homeScore = snap.hScore;
    this.awayScore = snap.aScore;
    this.homeYellows = snap.hYC;
    this.awayYellows = snap.aYC;
    this.homeReds = snap.hRC;
    this.awayReds = snap.aRC;

    if (this.ball.currentBallId !== snap.ballId) {
      this.ball.setBallStyle(snap.ballId);
      this.updateScoreboardHUD();
    }
    if (scoreChanged) {
      this.updateScoreboardHUD();
    }

    if (snap.weather && snap.weather !== this.weather) {
      this.setWeather(snap.weather, false);
    }

    if (this.tacticalStance !== snap.stance || this.difficulty !== snap.diff) {
      this.tacticalStance = snap.stance;
      this.difficulty = snap.diff;
      this.updateModeSpecificHUD();
    }

    this.updateClockHUD();

    this.ball.position.set(snap.bx, snap.by, snap.bz);
    this.ball.velocity.set(snap.bvx, snap.bvy, snap.bvz);
    this.ball.ownerId = snap.ownerId;
    this.ball.syncMesh();

    this.referee.position.set(snap.refX, 0, snap.refZ);
    this.referee.facingAngle = snap.refF;
    this.referee.group.position.copy(this.referee.position);
    this.referee.group.rotation.y = snap.refF;

    for (const ps of snap.players) {
      const p = this.players.find((pl) => pl.id === ps.id);
      if (!p) continue;
      p.position.set(ps.x, ps.y, ps.z);
      p.velocity.set(ps.vx, 0, ps.vz);
      p.facingAngle = ps.facing;
      p.controllerSlot = ps.slot;
      p.stamina = ps.stam;
      p.yellowCards = ps.yc;
      p.redCard = ps.rc;
      p.isSentOff = ps.sentOff;
      p.kickAnimTimer = ps.kickT;
      p.slideTimer = ps.slideT;
      p.fallenTimer = ps.fallT;
      p.diveTimer = ps.diveT;
      p.diveDirZ = ps.diveZ;
      p.skillTimer = ps.skillT;
      p.celebrationTimer = ps.celebT;
      if (ps.headT !== undefined) p.headerTimer = ps.headT;
      if (ps.headType) p.headerType = ps.headType;
      if (ps.slot === 'P1') this.controlledPlayer = p;
      if (ps.slot === 'P2') this.controlledPlayer2 = p;
    }
  }

  private updateGuestVisuals(dt: number): void {
    this.ball.update(dt);
    for (const p of this.players) {
      p.update(dt, p.controllerSlot === 'P2' && this.controls.isSprinting);
    }
    this.northLinesman.update(dt, this.awayPlayers, this.ball.position);
    this.southLinesman.update(dt, this.homePlayers, this.ball.position);
  }

  public updateScoreboardHUD(): void {
    const hName = document.getElementById('hud-home-name');
    const aName = document.getElementById('hud-away-name');
    const hScore = document.getElementById('hud-home-score');
    const aScore = document.getElementById('hud-away-score');
    const hColor = document.getElementById('hud-home-color');
    const aColor = document.getElementById('hud-away-color');
    const hCards = document.getElementById('hud-home-cards');
    const aCards = document.getElementById('hud-away-cards');
    const ballBadge = document.getElementById('hud-ball-name');

    if (hName) hName.textContent = `${this.homeTeam.flag} ${this.homeTeam.shortName}`;
    if (aName) aName.textContent = `${this.awayTeam.shortName} ${this.awayTeam.flag}`;
    if (hScore) hScore.textContent = String(this.homeScore);
    if (aScore) aScore.textContent = String(this.awayScore);
    if (hColor) hColor.style.background = this.homeTeam.uiHex;
    if (aColor) aColor.style.background = this.awayTeam.uiHex;

    if (hCards) {
      hCards.innerHTML =
        '🟨'.repeat(this.homeYellows) + (this.homeReds > 0 ? ' ' + '🟥'.repeat(this.homeReds) : '');
    }
    if (aCards) {
      aCards.innerHTML =
        '🟨'.repeat(this.awayYellows) + (this.awayReds > 0 ? ' ' + '🟥'.repeat(this.awayReds) : '');
    }

    if (ballBadge) {
      const cfg = WORLD_CUP_BALLS[this.ball.currentBallId];
      ballBadge.textContent = `⚽ ${cfg.name}`;
    }
  }

  public updateModeSpecificHUD(): void {
    const modeEl = document.getElementById('hud-mode-status');
    const diffEl = document.getElementById('hud-diff-status');
    const nextRoundBtn = document.getElementById('btn-quick-next-round');

    if (diffEl) {
      const prof = DIFFICULTY_PROFILES[this.difficulty];
      diffEl.textContent = `🎚️ 난이도: ${prof.shortKo}`;
    }

    if (!modeEl) return;

    if (this.gameMode === 'TOURNAMENT') {
      const roundLabel =
        this.tournamentRound === 1 ? '8강전(QF)' : this.tournamentRound === 2 ? '4강전(SF)' : '🏆 결승전(FINAL)';
      modeEl.textContent = `🏆 토너먼트: ${roundLabel}`;
      nextRoundBtn?.classList.remove('hidden');
    } else if (this.gameMode === 'PENALTY_SHOOTOUT') {
      const hMarks = this.shootoutHomeResults.map((r) => (r === 'O' ? '🟢' : '🔴')).join('') || '⚪';
      const aMarks = this.shootoutAwayResults.map((r) => (r === 'O' ? '🟢' : '🔴')).join('') || '⚪';
      modeEl.textContent = `🥅 승부차기 R${this.shootoutRound} | ${this.homeTeam.shortName}:${hMarks} vs ${this.awayTeam.shortName}:${aMarks}`;
      nextRoundBtn?.classList.add('hidden');
    } else if (this.gameMode === 'FREE_KICK_CHALLENGE') {
      modeEl.textContent = `🎯 프리킥 챌린지 S${this.fkChallengeStage}/5 | 점수: ${this.fkChallengeScore} PT (최고: ${this.fkChallengeBest})`;
      nextRoundBtn?.classList.add('hidden');
    } else if (this.gameMode === 'GK_SAVE_CHALLENGE') {
      const stageNum = ((this.gkChallengeStage - 1) % 10) + 1;
      modeEl.textContent = `🧤 GK 세이브 챌린지 S${stageNum}/10 | ${this.gkChallengeScore} PT (최고: ${this.career.stats.bestGkChallengeScore})`;
      nextRoundBtn?.classList.add('hidden');
    } else {
      const stanceKo =
        this.tacticalStance === 'ATTACK' ? '🔥총공격' : this.tacticalStance === 'DEFEND' ? '🛡️철벽수비' : '⚖️밸런스';
      modeEl.textContent = `📋 전술: ${stanceKo}`;
      nextRoundBtn?.classList.add('hidden');
    }
  }

  private updateClockHUD(): void {
    const clockEl = document.getElementById('hud-clock');
    const halfEl = document.getElementById('hud-half');
    if (!clockEl || !halfEl) return;

    const scaledMinutes = Math.min(90, Math.floor((this.matchClockSec / (this.halfDurationSec * 2)) * 90));
    const scaledSecs = Math.floor(((this.matchClockSec / (this.halfDurationSec * 2)) * 5400) % 60);
    const baseClock = `${String(scaledMinutes).padStart(2, '0')}:${String(scaledSecs).padStart(2, '0')}`;
    clockEl.textContent = this.refStoppageActive ? `${baseClock} +${this.refStoppageAddedMin}'` : baseClock;
    halfEl.textContent = this.half === 1 ? '1ST' : '2ND';
  }

  private updateRefereeStatusHUD(): void {
    const refEl = document.getElementById('hud-ref-status');
    if (!refEl) return;

    if (this.userRole === 'REFEREE') {
      if (this.matchState === 'REF_VAR_DECISION') {
        refEl.textContent = `📺 VAR 온필드 판독 중 • 평점 ${this.refRating.toFixed(1)}/10`;
      } else if (this.pendingRefIncident) {
        refEl.textContent = `🚨 판정 대기 중! (${this.pendingRefIncident.timeRemaining.toFixed(1)}s) • 평점 ${this.refRating.toFixed(1)}`;
      } else {
        const distTag =
          this.referee.currentDistanceToBall >= 6 && this.referee.currentDistanceToBall <= 17.5
            ? '시야 GOOD'
            : '거리 조절';
        refEl.textContent = `👨‍⚖️ YOU ${this.referee.currentDistanceToBall.toFixed(1)}m (${distTag}) • 평점 ${this.refRating.toFixed(1)}`;
      }
      return;
    }

    if (this.matchState === 'VAR_REVIEW') {
      refEl.textContent = `📺 주심 VAR 온필드 리뷰 판독 중`;
    } else if (this.matchState === 'FOUL_CINEMATIC') {
      refEl.textContent = `👨‍⚖️ 심판 파울 선언 중 (${this.activeFoul?.cardType || 'FOUL'})`;
    } else if (this.matchState === 'FREE_KICK_SETUP') {
      refEl.textContent = `👨‍⚖️ 심판 배니싱 스프레이 9.15m 관리 중`;
    } else if (this.matchState === 'PENALTY_SETUP') {
      refEl.textContent = `👨‍⚖️ 심판 페널티킥 라인 주시 중`;
    } else {
      refEl.textContent = `👨‍⚖️ 주심 ${this.referee.currentDistanceToBall.toFixed(1)}m • 🚩 부심 오프사이드 감시 중`;
    }
  }

  private onResize(): void {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }
}
