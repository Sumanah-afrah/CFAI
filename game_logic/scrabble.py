import os
import random
import time
import urllib.request
import json

class ScrabbleEngine:
    # Standard Scrabble Letter distributions and values
    LETTER_VALUES = {
        'A': 1, 'B': 3, 'C': 3, 'D': 2, 'E': 1, 'F': 4, 'G': 2, 'H': 4, 'I': 1,
        'J': 8, 'K': 5, 'L': 1, 'M': 3, 'N': 1, 'O': 1, 'P': 3, 'Q': 10, 'R': 1,
        'S': 1, 'T': 1, 'U': 1, 'V': 4, 'W': 4, 'X': 8, 'Y': 4, 'Z': 10
    }
    
    LETTER_BAG = (
        ['A']*9 + ['B']*2 + ['C']*2 + ['D']*4 + ['E']*12 + ['F']*2 + ['G']*3 +
        ['H']*2 + ['I']*9 + ['J']*1 + ['K']*1 + ['L']*4 + ['M']*2 + ['N']*6 +
        ['O']*8 + ['P']*2 + ['Q']*1 + ['R']*6 + ['S']*4 + ['T']*6 + ['U']*4 +
        ['V']*2 + ['W']*2 + ['X']*1 + ['Y']*2 + ['Z']*1
    )

    def __init__(self, board_size=15, dynamic_words=None):
        self.size = board_size
        self.board = [['' for _ in range(board_size)] for _ in range(board_size)]
        self.bag = list(self.LETTER_BAG)
        random.shuffle(self.bag)
        self.dictionary = set()
        self.load_dictionary(dynamic_words)
        self.bonus_grid = self.generate_bonuses()

    def load_dictionary(self, dynamic_words=None):
        # Load dictionary from words.txt in the same directory
        dir_path = os.path.dirname(os.path.abspath(__file__))
        dict_path = os.path.join(dir_path, 'words.txt')
        if os.path.exists(dict_path):
            with open(dict_path, 'r') as f:
                for line in f:
                    word = line.strip().upper()
                    if word:
                        self.dictionary.add(word)
        else:
            # Fallback if words.txt doesn't exist
            self.dictionary = {"CAT", "DOG", "PYTHON", "GAME", "BOARD", "AI", "QUEEN", "CONNECT", "SNAKE", "PLAY"}
        
        if dynamic_words:
            for w in dynamic_words:
                w_clean = w.strip().upper()
                if w_clean:
                    self.dictionary.add(w_clean)

    def generate_bonuses(self):
        # Generate symmetric double letter (DL), triple letter (TL), double word (DW), triple word (TW) multipliers
        grid = [['' for _ in range(self.size)] for _ in range(self.size)]
        
        # Simple symmetric multiplier rules for any grid size
        for r in range(self.size):
            for c in range(self.size):
                # Center is always a start star (functions like double word)
                if r == self.size // 2 and c == self.size // 2:
                    grid[r][c] = '★'
                    continue
                # Corners are Triple Words (TW)
                if (r in (0, self.size-1)) and (c in (0, self.size-1)):
                    grid[r][c] = 'TW'
                # Outer centers are Double Words (DW)
                elif (r in (0, self.size-1) and c == self.size // 2) or (c in (0, self.size-1) and r == self.size // 2):
                    grid[r][c] = 'DW'
                # Diagonals have Double Words (DW) or Double Letters (DL)
                elif r == c or r == (self.size - 1 - c):
                    if r in (1, self.size-2):
                        grid[r][c] = 'DW'
                    elif r in (2, self.size-3):
                        grid[r][c] = 'TL'
                    elif r in (3, self.size-4):
                        grid[r][c] = 'DL'
                # Symmetric Triple Letters (TL)
                elif (r % 4 == 0 and c % 4 == 0) and grid[r][c] == '':
                    grid[r][c] = 'TL'
                # Symmetric Double Letters (DL)
                elif ((r + c) % 5 == 0) and grid[r][c] == '':
                    grid[r][c] = 'DL'
        return grid

    def get_cell_multiplier(self, r, c):
        bonus = self.bonus_grid[r][c]
        if bonus == 'DL': return (2, 1) # (letter_mult, word_mult)
        if bonus == 'TL': return (3, 1)
        if bonus == 'DW' or bonus == '★': return (1, 2)
        if bonus == 'TW': return (1, 3)
        return (1, 1)

    def draw_tiles(self, count=7):
        tiles = []
        for _ in range(min(count, len(self.bag))):
            tiles.append(self.bag.pop())
        return tiles

    def return_tiles(self, tiles):
        self.bag.extend(tiles)
        random.shuffle(self.bag)

    def is_empty_board(self):
        for r in range(self.size):
            for c in range(self.size):
                if self.board[r][c] != '':
                    return False
        return True

    def get_word_at(self, r, c, direction, board_state):
        # Helper to extract a continuous word at (r, c) along direction
        start_r, start_c = r, c
        if direction == 'H':
            while start_c > 0 and board_state[start_r][start_c - 1] != '':
                start_c -= 1
            curr_c = start_c
            word = ""
            while curr_c < self.size and board_state[start_r][curr_c] != '':
                word += board_state[start_r][curr_c]
                curr_c += 1
            return word, start_r, start_c
        else:
            while start_r > 0 and board_state[start_r - 1][start_c] != '':
                start_r -= 1
            curr_r = start_r
            word = ""
            while curr_r < self.size and board_state[curr_r][start_c] != '':
                word += board_state[curr_r][start_c]
                curr_r += 1
            return word, start_r, start_c

    def calculate_placement_score(self, word, r, c, direction, fresh_indices, board_state=None, blank_coords=None):
        """
        Calculates score of a word placed on board, including adjacent cross-words!
        """
        if board_state is None:
            board_state = self.board
            
        total_score = 0
        word_mult = 1
        primary_word_score = 0
        
        # Calculate primary word score
        for i, char in enumerate(word):
            curr_r = r + (i if direction == 'V' else 0)
            curr_c = c + (0 if direction == 'V' else i)
            
            # Check if this coordinate is a blank tile
            is_blank = False
            if blank_coords and [curr_r, curr_c] in blank_coords:
                is_blank = True
                
            base_score = 0 if is_blank else self.LETTER_VALUES.get(char, 1)
            
            if i in fresh_indices:
                l_mult, w_mult = self.get_cell_multiplier(curr_r, curr_c)
                primary_word_score += base_score * l_mult
                word_mult *= w_mult
            else:
                primary_word_score += base_score
                
        total_score += primary_word_score * word_mult
        
        # Calculate secondary cross-words scores
        # Place temporarily on simulated board to check cross words
        temp_board = [row[:] for row in board_state]
        for i, char in enumerate(word):
            curr_r = r + (i if direction == 'V' else 0)
            curr_c = c + (0 if direction == 'V' else i)
            temp_board[curr_r][curr_c] = char
            
        cross_direction = 'V' if direction == 'H' else 'H'
        
        for i in fresh_indices:
            curr_r = r + (i if direction == 'V' else 0)
            curr_c = c + (0 if direction == 'V' else i)
            
            cross_word, start_r, start_c = self.get_word_at(curr_r, curr_c, cross_direction, temp_board)
            if len(cross_word) > 1:
                # Placed newly placed tile forms a vertical cross-word
                cross_word_score = 0
                cross_word_mult = 1
                
                # Check each character in the cross-word
                for j, char in enumerate(cross_word):
                    char_r = start_r + (j if cross_direction == 'V' else 0)
                    char_c = start_c + (0 if cross_direction == 'V' else j)
                    
                    is_blank = False
                    if blank_coords and [char_r, char_c] in blank_coords:
                        is_blank = True
                        
                    base_score = 0 if is_blank else self.LETTER_VALUES.get(char, 1)
                    
                    if char_r == curr_r and char_c == curr_c:
                        # Newly placed tile: apply multiplier
                        l_mult, w_mult = self.get_cell_multiplier(char_r, char_c)
                        cross_word_score += base_score * l_mult
                        cross_word_mult *= w_mult
                    else:
                        cross_word_score += base_score
                        
                total_score += cross_word_score * cross_word_mult
                
        return total_score

    def check_online_dictionary(self, word):
        word = word.strip().upper()
        if not word:
            return False
        url = f"https://api.dictionaryapi.dev/api/v2/entries/en/{word.lower()}"
        try:
            req = urllib.request.Request(
                url, 
                headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'}
            )
            with urllib.request.urlopen(req, timeout=3) as response:
                if response.status == 200:
                    # Valid word! Add to local dictionary
                    self.dictionary.add(word)
                    self.save_word_to_file(word)
                    return True
        except Exception as e:
            # If it returns a 404 or times out, it's not a valid word
            print(f"Online dictionary check failed for {word}: {e}")
        return False

    def is_valid_word(self, word, allow_online=False):
        word = word.upper()
        if word in self.dictionary:
            return True
        if allow_online:
            return self.check_online_dictionary(word)
        return False

    def validate_placement(self, word, r, c, direction, rack_letters, allow_online=False):
        """
        Checks if a word placement is legal, verifying BOTH primary and all adjacent cross-words formed!
        Returns (is_valid, reason, fresh_indices)
        """
        word = word.upper()
        word_len = len(word)
        if direction == 'H':
            if c + word_len > self.size:
                return False, "Word exceeds horizontal grid boundary", set()
        else:
            if r + word_len > self.size:
                return False, "Word exceeds vertical grid boundary", set()

        center = self.size // 2
        is_first_move = self.is_empty_board()
        covers_center = False
        intersects_existing = False
        fresh_indices = set()
        temp_rack = [char.upper() for char in rack_letters]

        for i, char in enumerate(word):
            curr_r = r + (i if direction == 'V' else 0)
            curr_c = c + (0 if direction == 'V' else i)

            # Check if this cell covers center
            if curr_r == center and curr_c == center:
                covers_center = True

            board_char = self.board[curr_r][curr_c]
            if board_char != '':
                if board_char != char:
                    return False, f"Conflict at ({curr_r}, {curr_c}): board has '{board_char}', word has '{char}'", set()
                intersects_existing = True
            else:
                if char in temp_rack:
                    temp_rack.remove(char)
                elif '_' in temp_rack:
                    temp_rack.remove('_')
                else:
                    return False, f"Letter '{char}' not available in rack", set()
                fresh_indices.add(i)

                for dr, dc in [(-1,0), (1,0), (0,-1), (0,1)]:
                    adj_r, adj_c = curr_r + dr, curr_c + dc
                    if 0 <= adj_r < self.size and 0 <= adj_c < self.size:
                        if self.board[adj_r][adj_c] != '':
                            intersects_existing = True

        if is_first_move:
            if not covers_center:
                return False, "First word must cross the center star cell", set()
        else:
            if not intersects_existing:
                return False, "Word must connect to or intersect with existing tiles on the board", set()
            if not fresh_indices:
                return False, "Must place at least one new letter from your rack", set()

        # Simulate placing tiles on board to perform cross-word and full-word verification
        temp_board = [row[:] for row in self.board]
        for i, char in enumerate(word):
            curr_r = r + (i if direction == 'V' else 0)
            curr_c = c + (0 if direction == 'V' else i)
            temp_board[curr_r][curr_c] = char

        # Verify that the full word formed along the line of placement is valid
        full_word, _, _ = self.get_word_at(r, c, direction, temp_board)
        if len(full_word) > 1:
            if not self.is_valid_word(full_word, allow_online=allow_online):
                return False, f"Placed word forms invalid word '{full_word}' along the line of placement", set()

        cross_direction = 'V' if direction == 'H' else 'H'
        for i in fresh_indices:
            curr_r = r + (i if direction == 'V' else 0)
            curr_c = c + (0 if direction == 'V' else i)
            
            cross_word, _, _ = self.get_word_at(curr_r, curr_c, cross_direction, temp_board)
            if len(cross_word) > 1:
                # Verify that the cross-word formed is in the dictionary
                if not self.is_valid_word(cross_word, allow_online=allow_online):
                    return False, f"Formed cross-word '{cross_word}' is not in the English dictionary", set()

        return True, "Valid placement", fresh_indices

    def save_word_to_file(self, word):
        word = word.strip().upper()
        if not word:
            return
        dir_path = os.path.dirname(os.path.abspath(__file__))
        dict_path = os.path.join(dir_path, 'words.txt')
        try:
            # Check if file exists, if so append, else create
            with open(dict_path, 'a') as f:
                f.write(f"\n{word}")
        except Exception as e:
            print("Failed to save word to words.txt:", e)

    def place_word(self, word, r, c, direction, rack_letters):
        """
        Executes placement if valid, returns score.
        """
        word = word.upper()
        is_valid, reason, fresh_indices = self.validate_placement(word, r, c, direction, rack_letters)
        if not is_valid:
            return False, reason, 0

        score = self.calculate_placement_score(word, r, c, direction, fresh_indices)
        
        # Perform placement
        for i, char in enumerate(word):
            curr_r = r + (i if direction == 'V' else 0)
            curr_c = c + (0 if direction == 'V' else i)
            self.board[curr_r][curr_c] = char

        return True, "Word placed successfully", score

    def find_all_suggestions(self, rack_letters, limit=5, blank_coords=None):
        """
        Searches the board for the highest-scoring valid placements using rack_letters.
        Demonstrates DFS & Greedy Best-First Search heuristics:
        1. Anchoring: finds all cells adjacent to existing letters.
        2. Greedy Scorer: evaluates generated candidate placements, picking highest scores.
        """
        start_time = time.perf_counter()
        suggestions = []
        nodes_expanded = 0
        explored_states = []

        is_first = self.is_empty_board()

        # Define candidate search coordinates
        anchors = []
        if is_first:
            anchors.append((self.size // 2, self.size // 2))
        else:
            for r in range(self.size):
                for c in range(self.size):
                    if self.board[r][c] != '':
                        anchors.append((r, c))

        # Words in dictionary that contain at least one character in rack or on board
        candidate_words = []
        # Filter dictionary to only words that could be made with rack + some letter on the board
        available_letters = {char.upper() for char in rack_letters}
        if not is_first:
            for r, c in anchors:
                available_letters.add(self.board[r][c])

        for word in self.dictionary:
            if len(word) <= len(rack_letters) + (0 if is_first else 1):
                # Simple check if letters in word are a subset of rack letters + board letters
                word_chars = list(word)
                possible = True
                temp_rack = [char.upper() for char in rack_letters]
                blanks = temp_rack.count('_') + sum(1 for c in rack_letters if c.islower())
                while '_' in temp_rack:
                    temp_rack.remove('_')
                for c in rack_letters:
                    if c.islower() and c.upper() in temp_rack:
                        temp_rack.remove(c.upper())
                
                # Check how many letters we would need from the rack
                rack_needed = 0
                for char in word_chars:
                    if char in temp_rack:
                        temp_rack.remove(char)
                    elif blanks > 0:
                        blanks -= 1
                    else:
                        rack_needed += 1
                        
                # We need at most 1 letter from the board in non-first moves, and 0 in first move
                if (is_first and rack_needed == 0) or (not is_first and rack_needed <= 1):
                    candidate_words.append(word)

        # Sort candidate words by length descending to check longer words first (DFS heuristic)
        candidate_words.sort(key=len, reverse=True)

        # Search placements
        for word in candidate_words[:300]: # Look at top candidate words to avoid massive search space
            nodes_expanded += 1
            word_len = len(word)
            
            for r in range(self.size):
                for c in range(self.size):
                    for direction in ['H', 'V']:
                        # Boundary checks
                        if direction == 'H' and c + word_len > self.size: continue
                        if direction == 'V' and r + word_len > self.size: continue
                        
                        # Validate
                        is_valid, _, fresh = self.validate_placement(word, r, c, direction, rack_letters)
                        if is_valid:
                            # Construct blank coordinates for this suggestion
                            sugg_blank_coords = list(blank_coords) if blank_coords else []
                            temp_rack = list(rack_letters)
                            for idx in fresh:
                                char = word[idx]
                                curr_r = r + (idx if direction == 'V' else 0)
                                curr_c = c + (0 if direction == 'V' else idx)
                                if char in temp_rack:
                                    temp_rack.remove(char)
                                elif char.lower() in temp_rack:
                                    temp_rack.remove(char.lower())
                                    sugg_blank_coords.append([curr_r, curr_c])
                                elif '_' in temp_rack:
                                    temp_rack.remove('_')
                                    sugg_blank_coords.append([curr_r, curr_c])

                            score = self.calculate_placement_score(word, r, c, direction, fresh, blank_coords=sugg_blank_coords)
                            suggestions.append({
                                "word": word,
                                "row": r,
                                "col": c,
                                "direction": direction,
                                "score": score,
                                "fresh": list(fresh)
                            })
                            explored_states.append(f"{word} at ({r},{c}) {direction}")

        # Greedy sort: pick highest scores
        suggestions.sort(key=lambda x: x["score"], reverse=True)
        exec_time = (time.perf_counter() - start_time) * 1000.0

        return {
            "suggestions": suggestions[:limit],
            "nodes_expanded": nodes_expanded,
            "explored_states_count": len(explored_states),
            "execution_time_ms": exec_time,
            "variables": ["Tile Rack", "Board Position"],
            "domains": [f"Words in dictionary (count: {len(self.dictionary)})", f"Grid cells (0-{self.size-1})"],
            "constraints": ["Word must exist in dictionary", "Letters must link to existing tiles on board", "Word must fit within board bounds", "Letters must match exact letters of overlapping board squares"]
        }

    def find_all_suggestions_hmm(self, rack_letters, limit=5, blank_coords=None, hidden_state="Balanced"):
        """
        Runs suggestions search guided by active player's HMM strategy style.
        If state is HighScoring: sorts to maximize word score/length.
        If state is Conserving: sorts to play fewer tiles and keep rare tiles.
        """
        res = self.find_all_suggestions(rack_letters, limit=20, blank_coords=blank_coords)
        suggestions = res.get("suggestions", [])
        
        if hidden_state == "HighScoring":
            suggestions.sort(key=lambda x: (x["score"], len(x["word"])), reverse=True)
        elif hidden_state == "Conserving":
            suggestions.sort(key=lambda x: (len(x["fresh"]), x["score"]))
        else:
            suggestions.sort(key=lambda x: x["score"], reverse=True)
            
        res["suggestions"] = suggestions[:limit]
        res["algorithm"] = f"HMM Search ({hidden_state})"
        return res

    def find_all_suggestions_bayes_net(self, rack_letters, limit=5, blank_coords=None):
        """
        Solves by calculating joint letter probability of proposed word placements
        (Bayesian transition model modeling letter dependencies).
        """
        res = self.find_all_suggestions(rack_letters, limit=20, blank_coords=blank_coords)
        suggestions = res.get("suggestions", [])
        
        bigram_probs = {
            ('T', 'H'): 0.8, ('H', 'E'): 0.75, ('A', 'N'): 0.6, ('E', 'R'): 0.65,
            ('I', 'N'): 0.7, ('O', 'N'): 0.62, ('R', 'E'): 0.58, ('E', 'S'): 0.55,
            ('E', 'D'): 0.52, ('T', 'E'): 0.48, ('T', 'I'): 0.46, ('A', 'R'): 0.45,
            ('E', 'N'): 0.44, ('A', 'T'): 0.43
        }
        
        for sug in suggestions:
            word = sug["word"]
            joint_prob = 1.0
            for i in range(len(word) - 1):
                bigram = (word[i], word[i+1])
                prob = bigram_probs.get(bigram, 0.1)
                joint_prob *= prob
            sug["bayes_joint_prob"] = joint_prob
            
        suggestions.sort(key=lambda x: x.get("bayes_joint_prob", 0.0), reverse=True)
        
        res["suggestions"] = suggestions[:limit]
        res["algorithm"] = "Bayesian Network Inference"
        return res
