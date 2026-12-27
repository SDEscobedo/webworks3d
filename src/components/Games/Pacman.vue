<script setup>
import { ref, onMounted, onUnmounted, watch } from 'vue';
import * as THREE from 'three';

// Game state
const gameState = ref({
  running: false,
  gameOver: false,
  score: 0,
  lives: 3,
  highScore: localStorage.getItem('pacman_highscore') || 0,
});

// Maze constants
const MAZE_WIDTH = 28;
const MAZE_HEIGHT = 28;
const CELL_SIZE = 1.2;
const WALL_HEIGHT = 1.5;
const PACMAN_SPEED = 0.12;
const GHOST_SPEED = 0.08;

// Three.js scene setup
let scene, camera, renderer, clock;
let pacman, ghosts = [];
let pellets = [];
let powerPellets = [];
let particles = [];
let wallMeshes = [];

// Direction vectors (4-way movement for classic feel)
const DIRECTIONS = [
  { x: 0, z: -1 }, // North
  { x: 1, z: 0 },  // East
  { x: 0, z: 1 },  // South
  { x: -1, z: 0 }, // West
];

// Player input
const keyBuffer = ref({});
let nextDirection = { x: 0, z: 0 };

// Game timers
let powerModeTimer = null;
let respawnTimer = null;

// Ghost AI states
const GHOST_STATE = {
  CHASE: 'chase',    // Blinky - direct chase
  AMBUSH: 'ambush',  // Pinky - target ahead of player
  SCATTER: 'scatter',// Inky - unpredictable
  RANDOM: 'random',   // Clyde - random when near corner, scatter otherwise
};

// Initialize Three.js scene
function initScene() {
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0a0a16);
  scene.fog = new THREE.FogExp2(0x0a0a16, 0.03);

  // Camera - isometric view (3/4 perspective)
  camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100);
  camera.position.set(MAZE_WIDTH * CELL_SIZE / 2 + 6, 18, MAZE_HEIGHT * CELL_SIZE / 2 + 6);
  camera.lookAt(MAZE_WIDTH * CELL_SIZE / 2, 5, MAZE_HEIGHT * CELL_SIZE / 2);

  // Renderer with shadows
  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  // Add to DOM
  const container = document.getElementById('game-container');
  if (container) {
    container.innerHTML = '';
    container.appendChild(renderer.domElement);
  }

  // Lighting
  const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
  scene.add(ambientLight);

  const directionalLight = new THREE.DirectionalLight(0xffeedd, 0.8);
  directionalLight.position.set(10, 20, 10);
  directionalLight.castShadow = true;
  directionalLight.shadow.mapSize.width = 1024;
  directionalLight.shadow.mapSize.height = 1024;
  scene.add(directionalLight);

  const pointLight = new THREE.PointLight(0x4a90e8, 0.3, 30);
  pointLight.position.set(MAZE_WIDTH * CELL_SIZE / 2, 15, MAZE_HEIGHT * CELL_SIZE / 2);
  scene.add(pointLight);

  clock = new THREE.Clock();
}

// Build the maze walls
function createMaze() {
  // Simple maze pattern (0 = wall, 1 = empty)
  const mazePattern = generateMazePattern();
  
  for (let z = 0; z < MAZE_HEIGHT; z++) {
    for (let x = 0; x < MAZE_WIDTH; x++) {
      if (!mazePattern[z][x]) { // Wall
        const geometry = new THREE.BoxGeometry(CELL_SIZE * 0.9, WALL_HEIGHT, CELL_SIZE * 0.9);
        const material = new THREE.MeshStandardMaterial({
          color: 0x2d5a27,
          roughness: 0.8,
          metalness: 0.1,
        });
        const wall = new THREE.Mesh(geometry, material);
        wall.position.set(
          x * CELL_SIZE + CELL_SIZE / 2,
          WALL_HEIGHT / 2,
          z * CELL_SIZE + CELL_SIZE / 2
        );
        wall.castShadow = true;
        wall.receiveShadow = true;
        scene.add(wall);
        wallMeshes.push(wall);
      } else { // Empty - add pellet
        const pelletGeo = new THREE.SphereGeometry(0.15, 8, 8);
        const pelletMat = new THREE.MeshStandardMaterial({
          color: 0xffa500,
          emissive: 0x336600,
          roughness: 0.4,
        });
        const pellet = new THREE.Mesh(pelletGeo, pelletMat);
        pellet.position.set(
          x * CELL_SIZE + CELL_SIZE / 2,
          0.2,
          z * CELL_SIZE + CELL_SIZE / 2
        );
        scene.add(pellet);
        pellets.push({ mesh: pellet, active: true });

        // Power pellet at corners and center
        if ((x === 1 || x === MAZE_WIDTH - 2) && (z === 1 || z === MAZE_HEIGHT - 2)) {
          const powerGeo = new THREE.SphereGeometry(0.35, 16, 16);
          const powerMat = new THREE.MeshStandardMaterial({
            color: 0xff69b4,
            emissive: 0x800080,
            transparent: true,
            opacity: 0.9,
          });
          const powerPellet = new THREE.Mesh(powerGeo, powerMat);
          powerPellet.position.copy(pellet.position);
          scene.add(powerPellet);
          powerPellets.push({ mesh: powerPellet, active: true, pulsePhase: 0 });
        }
      }

      // Add particle effects to empty cells
      addFloorParticles(x * CELL_SIZE + CELL_SIZE / 2, z * CELL_SIZE + CELL_SIZE / 2);
    }
  }

  return mazePattern;
}

// Generate a classic-style maze pattern
function generateMazePattern() {
  // Start with all walls
  const pattern = Array(MAZE_HEIGHT).fill().map(() => Array(MAZE_WIDTH).fill(0));

  // Create open paths (simplified version - could use proper maze algorithm)
  for (let z = 2; z < MAZE_HEIGHT - 2; z++) {
    // Every other column is open
    if (z % 2 === 0) {
      for (let x = 2; x < MAZE_WIDTH - 2; x += 2) {
        pattern[z][x] = 1;
      }
    } else {
      for (let x = 2; x < MAZE_WIDTH - 2; x++) {
        if (Math.random() < 0.7) {
          pattern[z][x] = 1;
        }
      }
    }
  }

  return pattern;
}

// Create Pac-Man
function createPacman(startX, startZ) {
  const geometry = new THREE.TorusGeometry(0.35, 0.08, 8, 16);
  const material = new THREE.MeshStandardMaterial({
    color: 0xffff00,
    emissive: 0x444400,
    roughness: 0.3,
  });
  const pacmanMesh = new THREE.Mesh(geometry, material);
  pacmanMesh.position.set(
    startX * CELL_SIZE + CELL_SIZE / 2,
    0.5,
    startZ * CELL_SIZE + CELL_SIZE / 2
  );
  scene.add(pacmanMesh);

  // Custom shader for mouth animation
  pacmanMesh.userData = {
    rotationY: 0,
    mouthAngle: 0.2,
    direction: 1,
  };

  return pacmanMesh;
}

// Create ghost class
class Ghost {
  constructor(color, name, startX, startZ, targetX = null) {
    this.color = color;
    this.name = name;
    
    const geometry = new THREE.SphereGeometry(0.35, 16, 16);
    let material;
    
    if (color === '#ff0000') {
      material = new THREE.MeshStandardMaterial({
        color: 0xff0000,
        emissive: 0x440000,
        roughness: 0.3,
      });
      this.state = GHOST_STATE.CHASE;
    } else if (color === '#ffb8ff') {
      material = new THREE.MeshStandardMaterial({
        color: 0xffb8ff,
        emissive: 0x440022,
        roughness: 0.3,
      });
      this.state = GHOST_STATE.AMBUSH;
    } else if (color === '#00ffff') {
      material = new THREE.MeshStandardMaterial({
        color: 0x00ffff,
        emissive: 0x002244,
        roughness: 0.3,
      });
      this.state = GHOST_STATE.SCATTER;
    } else if (color === '#ffb852') {
      material = new THREE.MeshStandardMaterial({
        color: 0xffb852,
        emissive: 0x442200,
        roughness: 0.3,
      });
      this.state = GHOST_STATE.RANDOM;
    }

    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(
      startX * CELL_SIZE + CELL_SIZE / 2,
      0.8, // Slightly elevated
      startZ * CELL_SIZE + CELL_SIZE / 2
    );
    
    scene.add(mesh);
    this.mesh = mesh;
    this.targetX = targetX;
    this.active = true;
    this.scared = false;
    this.respawnTimer = null;

    // Store original positions for respawn
    this.startPos = { x: startX * CELL_SIZE, z: startZ * CELL_SIZE };
  }

  update(delta) {
    if (!this.active || (this.respawnTimer && delta < this.respawnTimer)) return;

    // Calculate target position based on state
    const dx = this.getDeltaX();
    const dz = this.getDeltaZ();

    const targetPos = {
      x: this.mesh.position.x + dx * CELL_SIZE,
      z: this.mesh.position.z + dz * CELL_SIZE,
    };

    // Snap to grid when close enough (avoid getting stuck)
    const distToTarget = Math.sqrt(
      Math.pow(targetPos.x - targetPos.x, 2) +
      Math.pow(targetPos.z - targetPos.z, 2)
    );

    if (distToTarget < CELL_SIZE / 2) {
      // Align with grid
      this.mesh.position.x = Math.round((this.mesh.position.x - CELL_SIZE / 2) / CELL_SIZE) * CELL_SIZE + CELL_SIZE / 2;
      this.mesh.position.z = Math.round((this.mesh.position.z - CELL_SIZE / 2) / CELL_SIZE) * CELL_SIZE + CELL_SIZE / 2;
    } else {
      // Move towards target with smooth interpolation
      this.mesh.position.x += THREE.MathUtils.lerp(
        this.mesh.position.x,
        targetPos.x,
        GHOST_SPEED / (this.scared ? 0.4 : 1)
      );
      this.mesh.position.z += THREE.MathUtils.lerp(
        this.mesh.position.z,
        targetPos.z,
        GHOST_SPEED / (this.scared ? 0.4 : 1)
      );
    }

    // Update mesh rotation for smooth movement
    const angle = Math.atan2(dx, dz);
    this.mesh.rotation.y = -angle + Math.PI / 2;

    // Visual effects
    if (this.scared) {
      this.mesh.material.emissive.setHex(0x220022);
    } else if (!this.active) {
      this.mesh.scale.setScalar(1 + delta * 2);
    }

    return { x: dx, z: dz };
  }

  getDeltaX() {
    switch (this.state) {
      case GHOST_STATE.CHASE: // Direct chase (Blinky)
        const dx = playerPosition.x - this.mesh.position.x;
        const dz = playerPosition.z - this.mesh.position.z;
        return Math.sign(dx);

      case GHOST_STATE.AMBUSH: // Target 4 cells ahead (Pinky)
        const dx2 = playerPosition.x + 4 * CELL_SIZE - this.mesh.position.x;
        const dz2 = playerPosition.z + 4 * CELL_SIZE - this.mesh.position.z;
        return Math.sign(dx2);

      case GHOST_STATE.SCATTER: // Unpredictable movement (Inky)
        if (Math.random() < 0.3) {
          return [1, -1, 0][Math.floor(Math.random() * 3)];
        } else {
          const dx = playerPosition.x - this.mesh.position.x;
          const dz = playerPosition.z - this.mesh.position.z;
          return Math.sign(dx);
        }

      case GHOST_STATE.RANDOM: // Random when far, direct when near corner (Clyde)
        const distToCorner = Math.sqrt(
          Math.pow(this.mesh.position.x - (MAZE_WIDTH - 4) * CELL_SIZE, 2) +
          Math.pow(this.mesh.position.z - (MAZE_HEIGHT - 4) * CELL_SIZE, 2)
        );
        
        if (distToCorner < 8) {
          return Math.sign(playerPosition.x - this.mesh.position.x);
        } else {
          const dirs = [1, -1, 0];
          return dirs[Math.floor(Math.random() * 3)];
        }

      default:
        return 0;
    }
  }

  getDeltaZ() {
    switch (this.state) {
      case GHOST_STATE.CHASE: // Direct chase (Blinky)
        const dz = playerPosition.z - this.mesh.position.z;
        return Math.sign(dz);

      case GHOST_STATE.AMBUSH: // Target ahead with some Z offset (Pinky)
        const dz2 = playerPosition.z + 3 * CELL_SIZE - this.mesh.position.z;
        return Math.sign(dz2);

      case GHOST_STATE.SCATTER: // Unpredictable movement (Inky)
        if (Math.random() < 0.3) {
          return [1, -1, 0][Math.floor(Math.random() * 3)];
        } else {
          const dz = playerPosition.z - this.mesh.position.z;
          return Math.sign(dz);
        }

      case GHOST_STATE.RANDOM: // Random when far (Clyde)
        const distToCorner = Math.sqrt(
          Math.pow(this.mesh.position.x - (MAZE_WIDTH - 4) * CELL_SIZE, 2) +
          Math.pow(this.mesh.position.z - (MAZE_HEIGHT - 4) * CELL_SIZE, 2)
        );

        if (distToCorner < 8) {
          return Math.sign(playerPosition.z - this.mesh.position.z);
        } else {
          const dirs = [1, -1, 0];
          return dirs[Math.floor(Math.random() * 3)];
        }

      default:
        return 0;
    }
  }

  eatPellet() {
    // Pac-Man ate pellet near ghost - clear pellets and score points
    pellets.forEach(p => {
      if (p.active && p.mesh.position.distanceTo(this.mesh.position) < CELL_SIZE) {
        p.active = false;
        p.mesh.visible = false;
      }
    });

    powerPellets.forEach(pp => {
      if (pp.active && pp.mesh.position.distanceTo(this.mesh.position) < CELL_SIZE * 1.5) {
        pp.active = false;
        pp.mesh.visible = false;
        startPowerMode();
      }
    });
  }

  respawn() {
    this.respawnTimer = setTimeout(() => {
      this.active = true;
      this.scared = false;
      this.mesh.position.set(
        this.startPos.x + CELL_SIZE / 2,
        0.8,
        this.startPos.z + CELL_SIZE / 2
      );
      this.mesh.scale.setScalar(1);
    }, 3000);
  }

  die() {
    this.active = false;
    this.scared = true;
    this.mesh.material.emissive.setHex(0x110011);
    
    // Return to spawn point
    const startPos = this.startPos;
    setTimeout(() => {
      this.active = true;
      this.scared = false;
      this.mesh.position.set(startPos.x + CELL_SIZE / 2, 0.8, startPos.z + CELL_SIZE / 2);
      this.mesh.material.emissive.setHex(this.scared ? 0x110011 : 
        this.state === GHOST_STATE.CHASE ? '0xff0000' : 
        this.state === GHOST_STATE.AMBUSH ? '0xffb8ff' :
        this.state === GHOST_STATE.SCATTER ? '0x00ffff' : '0xffb852');
      respawnTimer = null;
    }, 3000);
  }
}

// Create all ghosts in their traditional starting positions
function createGhosts() {
  // Blinky (Red) - starts near Pac-Man, chases directly
  const blinky = new Ghost('#ff0000', 'Blinky', 12, 11);
  ghosts.push(blinky);

  // Pinky (Pink) - starts above, ambush mode
  const pinky = new Ghost('#ffb8ff', 'Pinky', 12, 23);
  ghosts.push(pinky);

  // Inky (Cyan) - starts left, scatter mode
  const inky = new Ghost('#00ffff', 'Inky', 6, 11);
  ghosts.push(inky);

  // Clyde (Orange) - starts right, random/chase mode
  const clyde = new Ghost('#ffb852', 'Clyde', 23, 11);
  ghosts.push(clyde);
}

// Create particles for floor effect
function addFloorParticles(x, z) {
  const particleGeo = new THREE.BufferGeometry();
  const particles = [];
  
  for (let i = 0; i < 5; i++) {
    const size = Math.random() * 0.1 + 0.02;
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(size, 4, 4),
      new THREE.MeshStandardMaterial({ color: 0x666666, roughness: 0.9 })
    );
    mesh.position.set(x + (Math.random() - 0.5) * 0.3, 0.1, z + (Math.random() - 0.5) * 0.3);
    scene.add(mesh);
    particles.push(mesh);
  }

  // Store for animation
  return particles;
}

// Particle system
function createParticleExplosion(pos, color = '#ffaa00') {
  const particleGeo = new THREE.BufferGeometry();
  const counts = [16];
  const positions = [];
  const colors = [];

  for (let i = 0; i < counts[0]; i++) {
    positions.push(pos.x, pos.y + 0.2, pos.z);
    colors.push(
      ((color[0] * 0.1) | 0) / 255,
      ((color[1] * 0.1) | 0) / 255,
      ((color[2] * 0.1) | 0) / 255
    );
  }

  particleGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  particleGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));

  const material = new THREE.PointsMaterial({
    size: 0.15,
    vertexColors: true,
    transparent: true,
    opacity: 0.8,
  });

  const particleSystem = new THREE.Points(particleGeo, material);
  scene.add(particleSystem);

  particles.push({
    mesh: particleSystem,
    velocity: { x: (Math.random() - 0.5) * 0.1, z: (Math.random() - 0.5) * 0.1 },
    life: 1.0,
  });

  return particleSystem;
}

// Power mode effects
function startPowerMode() {
  powerPellets.forEach(pp => pp.mesh.visible = false);
  gameState.currentScore += 50; // Bonus for eating all pellets in power mode area
  
  const now = Date.now();
  
  const interval = setInterval(() => {
    if (gameState.gameOver) {
      clearInterval(interval);
      return;
    }

    powerPellets.forEach(pp => {
      pp.mesh.visible = true;
      // Pulse effect
      const opacity = 0.5 + Math.sin((Date.now() - now) / 100 * 2) * 0.5;
      pp.mesh.material.opacity = opacity;
    });

    if (Date.now() - now > 7000) { // 7 seconds
      clearInterval(interval);
    }
  }, 100);
}

// Pac-Man animation
function animatePacman(delta) {
  if (!pacman || !gameState.running || gameState.gameOver) return;

  pacman.rotation.y += 0.2 * delta;
  pacman.userData.mouthAngle += 0.3 * PACMAN_SPEED * delta * pacman.userData.direction;
  if (pacman.userData.mouthAngle > 0.4 || pacman.userData.mouthAngle < 0.05) {
    pacman.userData.direction *= -1;
  }

  // Animate mouth
  const mouthGeo = new THREE.SphereGeometry(0.36 * Math.cos(pacman.userData.mouthAngle), 8, 8);
  const mouthMat = new THREE.MeshBasicMaterial({ color: 0xffff00 });
  const mouth = new THREE.Mesh(mouthGeo, mouthMat);
  pacman.add(mouth);
}

// Animation loop
function animate() {
  requestAnimationFrame(animate);

  const delta = Math.min(clock.getDelta(), 0.1);

  if (gameState.running && !gameState.gameOver) {
    // Update Pac-Man
    if (pacman && pacman.position.distanceTo({ x: playerPosition.x, y: 0, z: playerPosition.z }) < 0.1) {
      animatePacman(delta);
    }

    // Check pellet collisions
    checkPelletCollisions();
    ghosts.forEach(g => g.update(delta));
    updateParticles(delta);

    // Animate power pellets
    powerPellets.forEach(pp => {
      if (pp.active && pp.mesh.visible) {
        pp.pulsePhase += delta * 0.5;
        pp.mesh.scale.setScalar(1 + Math.sin(pp.pulsePhase) * 0.1);
      }
    });

    renderer.render(scene, camera);
  }
}

// Check pellet collisions
function checkPelletCollisions() {
  if (!pacman || !gameState.running || gameState.gameOver) return;

  const pPos = { x: pacman.position.x - CELL_SIZE / 2, z: pacman.position.z - CELL_SIZE / 2 };
  
  pellets.forEach(p => {
    if (p.active && Math.abs(p.mesh.position.x - pPos.x) < 0.2 && 
        Math.abs(p.mesh.position.z - pPos.z) < 0.2) {
      p.active = false;
      p.mesh.visible = false;
      gameState.currentScore += 10;
      
      // Check if all pellets eaten (level complete)
      const remainingPellets = pellets.filter(p => p.active).length;
      if (remainingPellets === 0) {
        // Level complete effect
        createParticleExplosion(
          { x: pacman.position.x, y: 1, z: pacman.position.z },
          '#00ff00'
        );
      }
    }
  });

  powerPellets.forEach(pp => {
    if (pp.active && Math.abs(pp.mesh.position.x - pPos.x) < 0.3 && 
        Math.abs(pp.mesh.position.z - pPos.z) < 0.3) {
      pp.active = false;
      pp.mesh.visible = false;
      powerPellets.forEach(p => p.mesh.material.emissive.setHex(0x800080));
    }
  });
}

// Update particles
function updateParticles(delta) {
  if (particles.length === 0) return;

  particles.forEach(p => {
    if (p.life > 0) {
      p.mesh.position.x += p.velocity.x * delta;
      p.mesh.position.z += p.velocity.z * delta;
      p.life -= delta * 0.5;
      p.mesh.material.opacity = p.life;
      
      if (p.life <= 0) {
        scene.remove(p.mesh);
      }
    }
  });

  particles = particles.filter(p => p.life > 0);
}

// Handle keyboard input
function handleKeyDown(event) {
  switch (event.key.toLowerCase()) {
    case 'w':
    case 'arrowup':
      nextDirection = { x: 0, z: -1 };
      break;
    case 'a':
    case 'arrowleft':
      nextDirection = { x: -1, z: 0 };
      break;
    case 's':
    case 'arrowdown':
      nextDirection = { x: 0, z: 1 };
      break;
    case 'd':
    case 'arrowright':
      nextDirection = { x: 1, z: 0 };
      break;
  }

  // Reset key buffer on any press
  keyBuffer.current = {};
}

// Mouse click to start/resume
function handleMouseDown(event) {
  if (!gameState.running && !gameState.gameOver) {
    startGame();
  } else if (gameState.gameOver) {
    resetGame();
  }
}

// Start game
function startGame() {
  gameState.running = true;
  gameState.score = 0;
  gameState.currentScore = 0;
  gameState.lives = 3;
  playerPosition = { x: 1, z: 2 };
  
  // Reset pellets and power pellets
  const pPos = playerPosition;
  pellets.forEach(p => {
    if (p.active && Math.abs(p.mesh.position.x - pPos.x) < CELL_SIZE / 2 && 
        Math.abs(p.mesh.position.z - pPos.z) < CELL_SIZE / 2) {
      p.active = false;
      p.mesh.visible = false;
    }
  });

  powerPellets.forEach(pp => {
    if (pp.active && Math.abs(pp.mesh.position.x - pPos.x) < CELL_SIZE && 
        Math.abs(pp.mesh.position.z - pPos.z) < CELL_SIZE) {
      pp.active = false;
      pp.mesh.visible = false;
    }
  });

  powerModeTimer = null;
  
  // Move pacman to player position
  pacman.position.set(pPos.x * CELL_SIZE + CELL_SIZE / 2, 0.5, pPos.z * CELL_SIZE + CELL_SIZE / 2);

  gameState.gameOver = false;
}

// Reset game
function resetGame() {
  gameState.running = true;
  gameState.gameOver = false;
  gameState.score = 0;
  gameState.currentScore = 0;
  gameState.lives = 3;
  playerPosition = { x: 1, z: 2 };

  // Reset all ghosts
  ghosts.forEach(g => {
    g.active = true;
    g.scared = false;
    g.mesh.position.set(
      g.startPos.x + CELL_SIZE / 2,
      0.8,
      g.startPos.z + CELL_SIZE / 2
    );
  });

  // Restore pellets and power pellets
  restorePellets();

  pacman.position.set(playerPosition.x * CELL_SIZE + CELL_SIZE / 2, 0.5, playerPosition.z * CELL_SIZE + CELL_SIZE / 2);

  clearTimeout(powerModeTimer);
}

// Restore pellets (simplified)
function restorePellets() {
  const pPos = playerPosition;
  pellets.forEach(p => {
    if (!p.active && Math.abs(p.mesh.position.x - pPos.x) < CELL_SIZE / 2 && 
        Math.abs(p.mesh.position.z - pPos.z) < CELL_SIZE / 2) {
      p.active = true;
      p.mesh.visible = true;
    }
  });

  powerPellets.forEach(pp => {
    if (!pp.active && Math.abs(pp.mesh.position.x - pPos.x) < CELL_SIZE && 
        Math.abs(pp.mesh.position.z - pPos.z) < CELL_SIZE) {
      pp.active = true;
      pp.mesh.visible = true;
    }
  });
}

// Collision detection with walls (simplified circle-wall collision)
function checkWallCollision(pos, nextPos) {
  for (const wall of wallMeshes) {
    const dist = new THREE.Vector3(nextPos.x, 0, nextPos.z)
      .distanceTo(new THREE.Vector3(wall.position.x, 0, wall.position.z));
    
    if (dist < CELL_SIZE / 2) {
      // Wall collision - stay in current position
      return true;
    }
  }
  return false;
}

// Main game component lifecycle
onMounted(() => {
  initScene();
  
  // Create maze and pellets
  createMaze();
  
  // Create Pac-Man at starting position
  pacman = createPacman(1, 2);
  
  // Create ghosts
  createGhosts();

  // Event listeners
  window.addEventListener('keydown', handleKeyDown);
  window.addEventListener('mousedown', handleMouseDown);
  window.addEventListener('touchstart', (e) => {
    e.preventDefault();
    handleMouseDown(e.touches[0]);
  });
  
  window.addEventListener('resize', () => {
    if (camera && renderer) {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    }
  });

  // Start game on mount
  startGame();
  
  // Animation loop
  animate();
});

onUnmounted(() => {
  if (clock) clock.stop();
  if (renderer) {
    renderer.dispose();
    const container = document.getElementById('game-container');
    if (container) container.innerHTML = '';
  }
  window.removeEventListener('keydown', handleKeyDown);
  window.removeEventListener('mousedown', handleMouseDown);
});

// Cleanup timers
import { ref } from 'vue';
let playerPosition = { x: 1, z: 2 };
</script>

<template>
  <div id="game-container"></div>
  
  <div class="game-info">
    <h1>Pac-Man: Ghost Manor</h1>
    <p>Score: {{ gameState.score }} | High Score: {{ gameState.highScore }}</p>
    <p>Lives: {{ gameState.lives }}</p>
    <button @click="gameState.running ? resetGame() : startGame()" class="btn">
      {{ gameState.gameOver ? 'Try Again' : (gameState.running ? 'Pause & Reset' : 'Start Game') }}
    </button>
  </div>

  <p class="instructions">
    Use W/↑, A/←, S/↓, D/→ to move. Collect all pellets to complete the level!
  </p>
</template>

<style scoped>
#game-container {
  width: 100%;
  height: 600px;
  background: linear-gradient(135deg, #1a1a2e 0%, #16213e 100%);
  border-radius: 8px;
  overflow: hidden;
}

.game-info {
  position: absolute;
  top: 10px;
  left: 10px;
  color: #fff;
  font-family: 'Arial', sans-serif;
  z-index: 100;
}

.btn {
  background: linear-gradient(45deg, #ff6b6b, #feca57);
  border: none;
  padding: 10px 20px;
  border-radius: 5px;
  color: #fff;
  font-weight: bold;
  cursor: pointer;
  margin-left: 10px;
}

.btn:hover {
  transform: scale(1.05);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
}

.instructions {
  position: absolute;
  bottom: 10px;
  left: 10px;
  color: #aaa;
  font-family: 'Arial', sans-serif;
  font-size: 14px;
}
</style>
