import time
import random
from collections import deque
import heapq

class SnakesLaddersBoard:
    def __init__(self, grid_size=10, seed=42):
        """
        grid_size: N for an N x N board (e.g. 10 means 100 cells).
        """
        self.grid_size = grid_size
        self.total_cells = grid_size * grid_size
        self.snakes = {}
        self.ladders = {}
        self.generate_board(seed)

    def cell_to_coords(self, cell):
        # 1-indexed cell to 0-indexed row & column
        zero_indexed = cell - 1
        r = zero_indexed // self.grid_size
        c = zero_indexed % self.grid_size
        # Account for zig-zag rows
        is_even_row = r % 2 == 1
        col = (self.grid_size - 1 - c) if is_even_row else c
        return r, col

    def do_intersect(self, p1, q1, p2, q2):
        def orientation(p, q, r):
            val = (q[1] - p[1]) * (r[0] - q[0]) - (q[0] - p[0]) * (r[1] - q[1])
            if val == 0: return 0
            return 1 if val > 0 else 2

        def on_segment(p, q, r):
            return (q[0] <= max(p[0], r[0]) and q[0] >= min(p[0], r[0]) and
                    q[1] <= max(p[1], r[1]) and q[1] >= min(p[1], r[1]))

        o1 = orientation(p1, q1, p2)
        o2 = orientation(p1, q1, q2)
        o3 = orientation(p2, q2, p1)
        o4 = orientation(p2, q2, q1)

        if o1 != o2 and o3 != o4:
            return True

        if o1 == 0 and on_segment(p1, p2, q1): return True
        if o2 == 0 and on_segment(p1, q2, q1): return True
        if o3 == 0 and on_segment(p2, p1, q2): return True
        if o4 == 0 and on_segment(p2, q1, q2): return True

        return False

    def generate_board(self, seed):
        # Seed for deterministic generation but configurable
        self.rng = random.Random(seed)
        
        # Determine minimal density of elements (approx 4% of board cells)
        num_elements = max(2, int(self.total_cells * 0.04))
        
        # We don't want snakes/ladders on the start (1) or the end (total_cells)
        available_cells = list(range(2, self.total_cells))
        self.rng.shuffle(available_cells)
        
        # Track 2D line segments to prevent visual overlaps/crossings
        ladder_segments = []
        snake_segments = []
        
        # Force a snake right before the winning cell (e.g. 99 on 100-cell grid)
        special_head = self.total_cells - 1
        special_tail = max(2, self.total_cells - self.grid_size * 2 - 5)
        self.snakes[special_head] = special_tail
        
        # Record special snake segment
        r_head, c_head = self.cell_to_coords(special_head)
        r_tail, c_tail = self.cell_to_coords(special_tail)
        snake_segments.append(((c_head, r_head), (c_tail, r_tail)))
        
        if special_head in available_cells:
            available_cells.remove(special_head)
        if special_tail in available_cells:
            available_cells.remove(special_tail)
            
        # Generate ladders (vertical and diagonal mixed: top row > bottom row, non-overlapping)
        for _ in range(num_elements):
            if len(available_cells) < 2:
                break
            
            success = False
            for bottom in list(available_cells):
                r_bottom, c_bottom = self.cell_to_coords(bottom)
                p1 = (c_bottom, r_bottom)
                
                # Decide if this ladder should try to be vertical or diagonal (50/50 chance)
                prefer_vertical = self.rng.choice([True, False])
                
                possible_tops = []
                for top in available_cells:
                    if top == bottom:
                        continue
                    r_top, c_top = self.cell_to_coords(top)
                    if r_top > r_bottom:
                        if prefer_vertical and c_top == c_bottom:
                            possible_tops.append(top)
                        elif not prefer_vertical and c_top != c_bottom:
                            possible_tops.append(top)
                            
                # Fallback: if preferred type is not available, accept any top in a higher row
                if not possible_tops:
                    for top in available_cells:
                        if top == bottom:
                            continue
                        r_top, c_top = self.cell_to_coords(top)
                        if r_top > r_bottom:
                            possible_tops.append(top)
                
                if possible_tops:
                    # Shuffle candidates to ensure variety
                    self.rng.shuffle(possible_tops)
                    valid_top = None
                    for top in possible_tops:
                        r_top, c_top = self.cell_to_coords(top)
                        q1 = (c_top, r_top)
                        # Ensure this ladder does not cross any existing ladders
                        if not any(self.do_intersect(p1, q1, p2, q2) for p2, q2 in ladder_segments):
                            valid_top = top
                            break
                    
                    if valid_top is not None:
                        self.ladders[bottom] = valid_top
                        r_top, c_top = self.cell_to_coords(valid_top)
                        ladder_segments.append((p1, (c_top, r_top)))
                        available_cells.remove(bottom)
                        available_cells.remove(valid_top)
                        success = True
                        break
            if not success:
                break

        # Generate snakes (tail < head, non-overlapping)
        for _ in range(num_elements):
            if len(available_cells) < 2:
                break
            
            success = False
            for head in list(available_cells):
                r_head, c_head = self.cell_to_coords(head)
                p1 = (c_head, r_head)
                
                possible_tails = [c for c in available_cells if c < head]
                if possible_tails:
                    self.rng.shuffle(possible_tails)
                    valid_tail = None
                    for tail in possible_tails:
                        r_tail, c_tail = self.cell_to_coords(tail)
                        q1 = (c_tail, r_tail)
                        # Ensure this snake does not cross any existing snakes (including the forced one)
                        if not any(self.do_intersect(p1, q1, p2, q2) for p2, q2 in snake_segments):
                            valid_tail = tail
                            break
                    
                    if valid_tail is not None:
                        self.snakes[head] = valid_tail
                        r_tail, c_tail = self.cell_to_coords(valid_tail)
                        snake_segments.append((p1, (c_tail, r_tail)))
                        available_cells.remove(head)
                        available_cells.remove(valid_tail)
                        success = True
                        break
            if not success:
                break

    def get_destination(self, cell):
        if cell in self.ladders:
            return self.ladders[cell], "ladder"
        if cell in self.snakes:
            return self.snakes[cell], "snake"
        return cell, "normal"

    def get_successors(self, cell):
        """
        Returns list of tuples (next_cell, roll, cost, step_description)
        UCS/A* step cost: 1 for even rolls, 2 for odd rolls to make algorithms differ!
        """
        successors = []
        for roll in range(1, 7):
            next_cell = cell + roll
            if next_cell <= self.total_cells:
                dest_cell, cell_type = self.get_destination(next_cell)
                cost = 1 + (roll % 2) # Cost is 1 for even roll, 2 for odd roll
                successors.append((dest_cell, roll, cost, cell_type))
        return successors

    def heuristic(self, cell):
        # Heuristic function for A* and Greedy
        # Optimistic estimate: remaining distance divided by maximum dice roll (6)
        return (self.total_cells - cell) / 6.0

    def solve_bfs(self, start=1):
        start_time = time.perf_counter()
        queue = deque([(start, [start], [])]) # (current_cell, path_cells, path_rolls)
        visited = {start}
        nodes_expanded = 0
        explored_states = []

        while queue:
            curr, path, rolls = queue.popleft()
            explored_states.append(curr)
            nodes_expanded += 1

            if curr == self.total_cells:
                exec_time = (time.perf_counter() - start_time) * 1000.0
                return {
                    "path": path,
                    "moves": rolls,
                    "nodes_expanded": nodes_expanded,
                    "explored_states": explored_states,
                    "execution_time_ms": exec_time,
                    "success": True,
                    "cost": sum(1 + (r % 2) for r in rolls)
                }

            for next_cell, roll, _, _ in self.get_successors(curr):
                if next_cell not in visited:
                    visited.add(next_cell)
                    queue.append((next_cell, path + [next_cell], rolls + [roll]))

        exec_time = (time.perf_counter() - start_time) * 1000.0
        return {
            "path": [],
            "moves": [],
            "nodes_expanded": nodes_expanded,
            "explored_states": explored_states,
            "execution_time_ms": exec_time,
            "success": False
        }

    def solve_dfs(self, start=1):
        start_time = time.perf_counter()
        stack = [(start, [start], [])]
        visited = set()
        nodes_expanded = 0
        explored_states = []

        # Limit DFS depth to avoid infinite cycles/huge searches
        max_depth = self.total_cells * 2
        
        while stack:
            curr, path, rolls = stack.pop()
            
            if curr in visited:
                continue
            visited.add(curr)
            explored_states.append(curr)
            nodes_expanded += 1

            if curr == self.total_cells:
                exec_time = (time.perf_counter() - start_time) * 1000.0
                return {
                    "path": path,
                    "moves": rolls,
                    "nodes_expanded": nodes_expanded,
                    "explored_states": explored_states,
                    "execution_time_ms": exec_time,
                    "success": True,
                    "cost": sum(1 + (r % 2) for r in rolls)
                }

            if len(path) > max_depth:
                continue

            # Push in reverse order to explore smaller rolls first
            for next_cell, roll, _, _ in reversed(self.get_successors(curr)):
                if next_cell not in visited:
                    stack.append((next_cell, path + [next_cell], rolls + [roll]))

        exec_time = (time.perf_counter() - start_time) * 1000.0
        return {
            "path": [],
            "moves": [],
            "nodes_expanded": nodes_expanded,
            "explored_states": explored_states,
            "execution_time_ms": exec_time,
            "success": False
        }

    def solve_ucs(self, start=1):
        start_time = time.perf_counter()
        # Priority queue stores tuples of (accumulated_cost, current_cell, path, rolls)
        pq = [(0, start, [start], [])]
        visited = {}
        nodes_expanded = 0
        explored_states = []

        while pq:
            cost, curr, path, rolls = heapq.heappop(pq)
            
            if curr in visited and visited[curr] <= cost:
                continue
            visited[curr] = cost
            explored_states.append(curr)
            nodes_expanded += 1

            if curr == self.total_cells:
                exec_time = (time.perf_counter() - start_time) * 1000.0
                return {
                    "path": path,
                    "moves": rolls,
                    "nodes_expanded": nodes_expanded,
                    "explored_states": explored_states,
                    "execution_time_ms": exec_time,
                    "success": True,
                    "cost": cost
                }

            for next_cell, roll, step_cost, _ in self.get_successors(curr):
                new_cost = cost + step_cost
                if next_cell not in visited or new_cost < visited[next_cell]:
                    heapq.heappush(pq, (new_cost, next_cell, path + [next_cell], rolls + [roll]))

        exec_time = (time.perf_counter() - start_time) * 1000.0
        return {
            "path": [],
            "moves": [],
            "nodes_expanded": nodes_expanded,
            "explored_states": explored_states,
            "execution_time_ms": exec_time,
            "success": False
        }

    def solve_astar(self, start=1):
        start_time = time.perf_counter()
        # Priority queue stores (f_score, g_score, current_cell, path, rolls)
        # f = g + h
        h_start = self.heuristic(start)
        pq = [(h_start, 0, start, [start], [])]
        visited = {}
        nodes_expanded = 0
        explored_states = []

        while pq:
            f, g, curr, path, rolls = heapq.heappop(pq)
            
            if curr in visited and visited[curr] <= g:
                continue
            visited[curr] = g
            explored_states.append(curr)
            nodes_expanded += 1

            if curr == self.total_cells:
                exec_time = (time.perf_counter() - start_time) * 1000.0
                return {
                    "path": path,
                    "moves": rolls,
                    "nodes_expanded": nodes_expanded,
                    "explored_states": explored_states,
                    "execution_time_ms": exec_time,
                    "success": True,
                    "cost": g
                }

            for next_cell, roll, step_cost, _ in self.get_successors(curr):
                new_g = g + step_cost
                new_f = new_g + self.heuristic(next_cell)
                if next_cell not in visited or new_g < visited[next_cell]:
                    heapq.heappush(pq, (new_f, new_g, next_cell, path + [next_cell], rolls + [roll]))

        exec_time = (time.perf_counter() - start_time) * 1000.0
        return {
            "path": [],
            "moves": [],
            "nodes_expanded": nodes_expanded,
            "explored_states": explored_states,
            "execution_time_ms": exec_time,
            "success": False
        }

    def solve_greedy(self, start=1):
        start_time = time.perf_counter()
        # Priority queue stores (h_score, current_cell, path, rolls)
        pq = [(self.heuristic(start), start, [start], [])]
        visited = set()
        nodes_expanded = 0
        explored_states = []

        while pq:
            h, curr, path, rolls = heapq.heappop(pq)
            
            if curr in visited:
                continue
            visited.add(curr)
            explored_states.append(curr)
            nodes_expanded += 1

            if curr == self.total_cells:
                exec_time = (time.perf_counter() - start_time) * 1000.0
                return {
                    "path": path,
                    "moves": rolls,
                    "nodes_expanded": nodes_expanded,
                    "explored_states": explored_states,
                    "execution_time_ms": exec_time,
                    "success": True,
                    "cost": sum(1 + (r % 2) for r in rolls)
                }

            for next_cell, roll, _, _ in self.get_successors(curr):
                if next_cell not in visited:
                    heapq.heappush(pq, (self.heuristic(next_cell), next_cell, path + [next_cell], rolls + [roll]))

        exec_time = (time.perf_counter() - start_time) * 1000.0
        return {
            "path": [],
            "moves": [],
            "nodes_expanded": nodes_expanded,
            "explored_states": explored_states,
            "execution_time_ms": exec_time,
            "success": False
        }

    def solve_hmm(self, start=1):
        """
        Solves using HMM-derived step costs (e.g. state-dependent transition costs).
        """
        start_time = time.perf_counter()
        pq = [(0.0, start, [start], [])] # (cost, current, path, rolls)
        visited = {}
        nodes_expanded = 0
        explored_states = []
        
        while pq:
            cost, curr, path, rolls = heapq.heappop(pq)
            if curr in visited and visited[curr] <= cost:
                continue
            visited[curr] = cost
            explored_states.append(curr)
            nodes_expanded += 1
            
            if curr == self.total_cells:
                exec_time = (time.perf_counter() - start_time) * 1000.0
                return {
                    "path": path,
                    "moves": rolls,
                    "nodes_expanded": nodes_expanded,
                    "explored_states": explored_states,
                    "execution_time_ms": exec_time,
                    "success": True,
                    "cost": cost,
                    "algorithm": "Hidden Markov Model Search"
                }
                
            for next_cell, roll, _, cell_type in self.get_successors(curr):
                if cell_type == "ladder":
                    step_cost = 1.5
                elif cell_type == "snake":
                    step_cost = 15.0
                else:
                    step_cost = 4.0 if roll <= 3 else 3.0
                    
                new_cost = cost + step_cost
                if next_cell not in visited or new_cost < visited[next_cell]:
                    heapq.heappush(pq, (new_cost, next_cell, path + [next_cell], rolls + [roll]))
                    
        exec_time = (time.perf_counter() - start_time) * 1000.0
        return {
            "path": [],
            "moves": [],
            "nodes_expanded": nodes_expanded,
            "explored_states": explored_states,
            "execution_time_ms": exec_time,
            "success": False
        }

    def solve_bayes_net(self, start=1):
        """
        Solves by finding the path that maximizes the joint posterior probability
        of transitions (minimizing the sum of negative log transition probabilities).
        """
        import math
        start_time = time.perf_counter()
        pq = [(0.0, start, [start], [])] # (neg_log_prob, current, path, rolls)
        visited = {}
        nodes_expanded = 0
        explored_states = []
        
        while pq:
            neg_log_prob, curr, path, rolls = heapq.heappop(pq)
            if curr in visited and visited[curr] <= neg_log_prob:
                continue
            visited[curr] = neg_log_prob
            explored_states.append(curr)
            nodes_expanded += 1
            
            if curr == self.total_cells:
                exec_time = (time.perf_counter() - start_time) * 1000.0
                return {
                    "path": path,
                    "moves": rolls,
                    "nodes_expanded": nodes_expanded,
                    "explored_states": explored_states,
                    "execution_time_ms": exec_time,
                    "success": True,
                    "cost": neg_log_prob,
                    "algorithm": "Bayesian Network Search"
                }
                
            for next_cell, roll, _, cell_type in self.get_successors(curr):
                if cell_type == "ladder":
                    prob = 0.35
                elif cell_type == "snake":
                    prob = 0.05
                else:
                    prob = 0.15
                    
                step_neg_log = -math.log(prob)
                new_neg_log = neg_log_prob + step_neg_log
                if next_cell not in visited or new_neg_log < visited[next_cell]:
                    heapq.heappush(pq, (new_neg_log, next_cell, path + [next_cell], rolls + [roll]))
                    
        exec_time = (time.perf_counter() - start_time) * 1000.0
        return {
            "path": [],
            "moves": [],
            "nodes_expanded": nodes_expanded,
            "explored_states": explored_states,
            "execution_time_ms": exec_time,
            "success": False
        }
