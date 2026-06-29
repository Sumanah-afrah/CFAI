import math

class BayesWinProbabilityCalculator:
    @staticmethod
    def calculate_posteriors(priors, likelihoods):
        """
        Applies Bayes' Theorem: P(Player_i wins | State) = P(State | Player_i wins) * P(Player_i wins) / P(State)
        
        Parameters:
            priors: list of prior probabilities [P_1, P_2, ..., P_n]
            likelihoods: list of likelihoods [L_1, L_2, ..., L_n]
            
        Returns:
            posteriors: list of posterior probabilities [Posterior_1, ..., Posterior_n] (sums to 1.0)
        """
        if not priors or not likelihoods or len(priors) != len(likelihoods):
            # Fallback to uniform if sizes mismatch
            n = len(priors) if priors else (len(likelihoods) if likelihoods else 2)
            return [1.0 / n] * n

        # Numerator: Prior * Likelihood
        numerators = [p * l for p, l in zip(priors, likelihoods)]
        total = sum(numerators)
        
        if total == 0:
            # Fallback to uniform if sum is zero
            return [1.0 / len(priors)] * len(priors)
            
        # Divide by total (which represents P(State), the marginal likelihood/normalizer)
        return [num / total for num in numerators]

    @staticmethod
    def get_snakes_likelihoods(positions, total_cells=100):
        """
        For Snakes and Ladders, likelihood of state given player wins is modeled 
        as exponential relative progress to the finish cell.
        """
        # Scale parameter (width of typical progress gap)
        scale = max(10, total_cells / 3.0)
        
        # Calculate raw likelihoods: exp((pos - 1) / scale)
        raw_likes = [math.exp((pos - 1) / scale) for pos in positions]
        return raw_likes

    @staticmethod
    def get_connect4_likelihoods(scores):
        """
        For Connect Four, likelihood is modeled based on evaluation scores.
        Stable softmax is applied to prevent exponents of large scores from overflowing.
        """
        # Temperature parameter for probability scaling
        T = 50.0
        
        max_score = max(scores)
        # Shift scores for numerical stability
        raw_likes = [math.exp((s - max_score) / T) for s in scores]
        return raw_likes

    @staticmethod
    def get_queens_likelihoods(queens_placed_counts, valid_moves_counts, n=8):
        """
        For N-Queens, likelihood of winning is modeled based on active queens placed 
        plus safe board coverage.
        """
        scale = float(n)
        likes = []
        for q, v in zip(queens_placed_counts, valid_moves_counts):
            # Strength metric incorporates both number of queens placed and valid slots left
            strength = q + (v / (n * n))
            likes.append(math.exp(strength / scale))
        return likes

    @staticmethod
    def get_scrabble_likelihoods(scores):
        """
        For Scrabble, likelihood of state given player wins is modeled 
        as exponential relative score.
        """
        # Typical score scale factor
        scale = 50.0
        
        max_score = max(scores)
        # Stable exponentiation
        raw_likes = [math.exp((s - max_score) / scale) for s in scores]
        return raw_likes
