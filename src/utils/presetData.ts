import type { CharacterBlock } from '../types/cad';
import { computeCharacterBoundingBox } from './blockUtils';

function createCustomPreset(
  id: string,
  name: string,
  size: 'sm' | 'med' | 'lg',
  category: CharacterBlock['category'],
  dots: string[]
): CharacterBlock {
  const bbox = computeCharacterBoundingBox(dots);
  return {
    id,
    name,
    size,
    category,
    dots,
    width: bbox.width,
    height: bbox.height
  };
}

export const INITIAL_PRESET_CHARACTERS: CharacterBlock[] = [
  createCustomPreset('num_0_sm', '0', 'sm', 'numbers', [
    '8,6', '9,6', '6,7', '9,7', '6,8', '9,8', '5,9', '8,9', '6,10', '7,10'
  ]),

  createCustomPreset('num_1_sm', '1', 'sm', 'numbers', [
    '8,6', '9,6', '8,7', '8,8', '7,9', '6,10', '7,10', '8,10'
  ]),

  createCustomPreset('num_2_sm', '2', 'sm', 'numbers', [
    '7,6', '8,6', '9,6', '9,7', '7,8', '8,8', '5,9', '5,10', '6,10', '7,10', '8,10'
  ]),

  createCustomPreset('num_3_sm', '3', 'sm', 'numbers', [
    '7,6', '8,6', '9,6', '9,7', '7,8', '8,8', '8,9', '5,10', '6,10', '7,10'
  ]),

  createCustomPreset('num_4_sm', '4', 'sm', 'numbers', [
    '7,6', '9,6', '6,7', '8,7', '6,8', '7,8', '8,8', '9,8', '7,9', '7,10'
  ]),

  createCustomPreset('num_5_sm', '5', 'sm', 'numbers', [
    '7,6', '8,6', '9,6', '10,6', '6,7', '6,8', '7,8', '8,8', '8,9', '5,10', '6,10', '7,10'
  ]),

  createCustomPreset('num_6_sm', '6', 'sm', 'numbers', [
    '8,6', '9,6', '6,7', '6,8', '7,8', '8,8', '5,9', '8,9', '6,10', '7,10'
  ]),

  createCustomPreset('num_7_sm', '7', 'sm', 'numbers', [
    '7,6', '8,6', '9,6', '10,6', '9,7', '8,8', '6,9', '6,10'
  ]),

  createCustomPreset('num_8_sm', '8', 'sm', 'numbers', [
    '8,6', '9,6', '6,7', '9,7', '7,8', '8,8', '5,9', '8,9', '6,10', '7,10'
  ]),

  createCustomPreset('num_9_sm', '9', 'sm', 'numbers', [
    '8,6', '9,6', '6,7', '9,7', '7,8', '8,8', '9,8', '8,9', '6,10', '7,10'
  ]),

  createCustomPreset('num_0_med', '0', 'med', 'numbers', [
    '7,4', '8,4', '9,4', '5,5', '9,5', '5,6', '9,6', '4,7', '8,7', '4,8', '8,8', '3,9', '7,9', '4,10', '5,10', '6,10'
  ]),

  createCustomPreset('num_1_med', '1', 'med', 'numbers', [
    '6,5', '8,4', '7,5', '7,6', '6,7', '6,8', '5,9', '3,10', '4,10', '5,10', '6,10', '7,10'
  ]),

  createCustomPreset('num_2_med', '2', 'med', 'numbers', [
    '7,4', '8,4', '9,4', '5,5', '9,5', '9,6', '6,7', '7,7', '5,8', '3,9', '3,10', '4,10', '5,10', '6,10', '7,10'
  ]),

  createCustomPreset('num_3_med', '3', 'med', 'numbers', [
    '6,4', '7,4', '8,4', '9,4', '10,4', '8,5', '7,6', '8,6', '8,7', '8,8', '3,9', '7,9', '4,10', '5,10', '6,10'
  ]),

  createCustomPreset('num_4_med', '4', 'med', 'numbers', [
    '9,4', '7,5', '8,5', '6,6', '8,6', '4,7', '5,7', '6,7', '7,7', '8,7', '7,8', '6,9', '6,10'
  ]),

  createCustomPreset('num_5_med', '5', 'med', 'numbers', [
    '6,4', '7,4', '8,4', '9,4', '10,4', '5,5', '5,6', '6,6', '7,6', '8,6', '8,7', '8,8', '3,9', '7,9', '4,10', '5,10', '6,10'
  ]),

  createCustomPreset('num_6_med', '6', 'med', 'numbers', [
    '7,4', '8,4', '9,4', '5,5', '5,6', '6,6', '7,6', '8,6', '4,7', '8,7', '4,8', '8,8', '3,9', '7,9', '4,10', '5,10', '6,10'
  ]),

  createCustomPreset('num_7_med', '7', 'med', 'numbers', [
    '6,4', '7,4', '8,4', '9,4', '10,4', '9,5', '8,6', '6,7', '5,8', '4,9', '4,10'
  ]),

  createCustomPreset('num_8_med', '8', 'med', 'numbers', [
    '7,4', '8,4', '9,4', '5,5', '9,5', '6,6', '7,6', '8,6', '4,7', '8,7', '4,8', '8,8', '3,9', '7,9', '4,10', '5,10', '6,10'
  ]),

  createCustomPreset('num_9_med', '9', 'med', 'numbers', [
    '7,4', '8,4', '9,4', '5,5', '9,5', '5,6', '9,6', '5,7', '6,7', '7,7', '8,7', '8,8', '7,9', '4,10', '5,10', '6,10'
  ]),

  createCustomPreset('char_A_med', 'A', 'med', 'letters_upper', [
    '8,4', '6,5', '8,5', '5,6', '9,6', '4,7', '5,7', '6,7', '7,7', '8,7', '4,8', '8,8', '3,9', '7,9', '3,10', '7,10'
  ]),

  createCustomPreset('char_B_med', 'B', 'med', 'letters_upper', [
    '6,4', '7,4', '8,4', '9,4', '5,5', '9,5', '5,6', '9,6', '4,7', '5,7', '6,7', '7,7', '4,8', '8,8', '3,9', '7,9', '3,10', '4,10', '5,10', '6,10'
  ]),

  createCustomPreset('char_C_med', 'C', 'med', 'letters_upper', [
    '7,4', '8,4', '9,4', '10,4', '5,5', '5,6', '4,7', '4,8', '3,9', '4,10', '5,10', '6,10', '7,10'
  ]),

  createCustomPreset('char_D_med', 'D', 'med', 'letters_upper', [
    '6,4', '7,4', '8,4', '9,4', '5,5', '9,5', '5,6', '9,6', '4,7', '8,7', '4,8', '8,8', '3,9', '7,9', '3,10', '4,10', '5,10', '6,10'
  ]),

  createCustomPreset('char_E_med', 'E', 'med', 'letters_upper', [
    '6,4', '7,4', '8,4', '9,4', '10,4', '5,5', '5,6', '4,7', '5,7', '6,7', '7,7', '8,7', '4,8', '3,9', '3,10', '4,10', '5,10', '6,10', '7,10'
  ]),

  createCustomPreset('char_F_med', 'F', 'med', 'letters_upper', [
    '6,4', '7,4', '8,4', '9,4', '10,4', '5,5', '5,6', '4,7', '5,7', '6,7', '7,7', '4,8', '3,9', '3,10'
  ]),

  createCustomPreset('char_G_med', 'G', 'med', 'letters_upper', [
    '7,4', '8,4', '9,4', '10,4', '5,5', '5,6', '4,7', '6,7', '7,7', '8,7', '4,8', '8,8', '3,9', '7,9', '4,10', '5,10', '6,10', '7,10'
  ]),

  createCustomPreset('char_H_med', 'H', 'med', 'letters_upper', [
    '6,4', '10,4', '5,5', '9,5', '5,6', '9,6', '4,7', '5,7', '6,7', '7,7', '8,7', '4,8', '8,8', '3,9', '7,9', '3,10', '7,10'
  ]),

  createCustomPreset('char_I_med', 'I', 'med', 'letters_upper', [
    '6,4', '7,4', '8,4', '9,4', '10,4', '7,5', '7,6', '6,7', '6,8', '5,9', '3,10', '4,10', '5,10', '6,10', '7,10'
  ]),

  createCustomPreset('char_J_med', 'J', 'med', 'letters_upper', [
    '6,4', '7,4', '8,4', '9,4', '10,4', '8,5', '8,6', '7,7', '7,8', '3,9', '6,9', '4,10', '5,10'
  ]),

  createCustomPreset('char_K_med', 'K', 'med', 'letters_upper', [
    '6,4', '10,4', '5,5', '8,5', '5,6', '7,6', '4,7', '5,7', '4,8', '6,8', '3,9', '6,9', '3,10', '7,10'
  ]),

  createCustomPreset('char_L_med', 'L', 'med', 'letters_upper', [
    '6,4', '5,5', '5,6', '4,7', '4,8', '3,9', '3,10', '4,10', '5,10', '6,10', '7,10'
  ]),

  createCustomPreset('char_M_med', 'M', 'med', 'letters_upper', [
    '6,4', '10,4', '5,5', '6,5', '8,5', '9,5', '5,6', '7,6', '9,6', '4,7', '8,7', '4,8', '8,8', '3,9', '7,9', '3,10', '7,10'
  ]),

  createCustomPreset('char_N_med', 'N', 'med', 'letters_upper', [
    '6,4', '10,4', '5,5', '6,5', '9,5', '5,6', '7,6', '9,6', '4,7', '7,7', '8,7', '4,8', '8,8', '3,9', '7,9', '3,10', '7,10'
  ]),

  createCustomPreset('char_O_med', 'O', 'med', 'letters_upper', [
    '7,4', '8,4', '9,4', '5,5', '9,5', '5,6', '9,6', '4,7', '8,7', '4,8', '8,8', '3,9', '7,9', '4,10', '5,10', '6,10'
  ]),

  createCustomPreset('char_P_med', 'P', 'med', 'letters_upper', [
    '6,4', '7,4', '8,4', '9,4', '5,5', '9,5', '5,6', '9,6', '4,7', '5,7', '6,7', '7,7', '4,8', '3,9', '3,10'
  ]),

  createCustomPreset('char_Q_med', 'Q', 'med', 'letters_upper', [
    '7,4', '8,4', '9,4', '5,5', '9,5', '5,6', '9,6', '4,7', '8,7', '4,8', '7,8', '8,8', '3,9', '7,9', '4,10', '5,10', '7,10', '7,11'
  ]),

  createCustomPreset('char_R_med', 'R', 'med', 'letters_upper', [
    '6,4', '7,4', '8,4', '9,4', '5,5', '9,5', '5,6', '9,6', '4,7', '5,7', '6,7', '7,7', '4,8', '7,8', '3,9', '7,9', '3,10', '7,10'
  ]),

  createCustomPreset('char_S_med', 'S', 'med', 'letters_upper', [
    '7,4', '8,4', '9,4', '10,4', '5,5', '5,6', '6,6', '7,6', '8,6', '8,7', '8,8', '3,9', '7,9', '3,10', '4,10', '5,10', '6,10'
  ]),

  createCustomPreset('char_T_med', 'T', 'med', 'letters_upper', [
    '6,4', '7,4', '8,4', '9,4', '10,4', '7,5', '7,6', '6,7', '6,8', '5,9', '5,10'
  ]),

  createCustomPreset('char_U_med', 'U', 'med', 'letters_upper', [
    '6,4', '10,4', '5,5', '9,5', '5,6', '9,6', '4,7', '8,7', '4,8', '8,8', '3,9', '7,9', '4,10', '5,10', '6,10'
  ]),

  createCustomPreset('char_V_med', 'V', 'med', 'letters_upper', [
    '6,4', '10,4', '5,5', '9,5', '6,6', '8,6', '5,7', '7,7', '5,8', '7,8', '5,9', '5,10'
  ]),

  createCustomPreset('char_W_med', 'W', 'med', 'letters_upper', [
    '6,4', '10,4', '5,5', '9,5', '5,6', '9,6', '4,7', '6,7', '8,7', '4,8', '6,8', '8,8', '3,9', '4,9', '6,9', '7,9', '3,10', '7,10'
  ]),

  createCustomPreset('char_X_med', 'X', 'med', 'letters_upper', [
    '6,4', '10,4', '6,5', '8,5', '7,6', '5,7', '7,7', '4,8', '8,8', '3,9', '7,9', '3,10', '7,10'
  ]),

  createCustomPreset('char_Y_med', 'Y', 'med', 'letters_upper', [
    '6,4', '10,4', '6,5', '8,5', '7,6', '6,7', '6,8', '5,9', '5,10'
  ]),

  createCustomPreset('char_Z_med', 'Z', 'med', 'letters_upper', [
    '6,4', '7,4', '8,4', '9,4', '10,4', '9,5', '8,6', '6,7', '5,8', '3,9', '3,10', '4,10', '5,10', '6,10', '7,10'
  ]),

  createCustomPreset('char_A_sm', 'A', 'sm', 'letters_upper', [
    '8,6', '6,7', '8,7', '6,8', '7,8', '8,8', '5,9', '7,9', '5,10', '7,10'
  ]),

  createCustomPreset('char_B_sm', 'B', 'sm', 'letters_upper', [
    '7,6', '8,6', '9,6', '6,7', '8,7', '6,8', '7,8', '5,9', '7,9', '5,10', '6,10', '7,10'
  ]),

  createCustomPreset('char_C_sm', 'C', 'sm', 'letters_upper', [
    '8,6', '9,6', '6,7', '6,8', '5,9', '6,10', '7,10'
  ]),

  createCustomPreset('char_D_sm', 'D', 'sm', 'letters_upper', [
    '7,6', '8,6', '6,7', '8,7', '6,8', '8,8', '5,9', '7,9', '5,10', '6,10'
  ]),

  createCustomPreset('char_E_sm', 'E', 'sm', 'letters_upper', [
    '7,6', '8,6', '9,6', '6,7', '6,8', '7,8', '5,9', '5,10', '6,10', '7,10'
  ]),

  createCustomPreset('char_F_sm', 'F', 'sm', 'letters_upper', [
    '7,6', '8,6', '9,6', '6,7', '6,8', '7,8', '5,9', '5,10'
  ]),

  createCustomPreset('char_G_sm', 'G', 'sm', 'letters_upper', [
    '8,6', '9,6', '6,7', '6,8', '8,8', '5,9', '7,9', '6,10', '7,10'
  ]),

  createCustomPreset('char_H_sm', 'H', 'sm', 'letters_upper', [
    '7,6', '9,6', '6,7', '8,7', '6,8', '7,8', '8,8', '5,9', '7,9', '5,10', '7,10'
  ]),

  createCustomPreset('char_I_sm', 'I', 'sm', 'letters_upper', [
    '7,6', '8,6', '9,6', '7,7', '7,8', '6,9', '5,10', '6,10', '7,10'
  ]),

  createCustomPreset('char_J_sm', 'J', 'sm', 'letters_upper', [
    '7,6', '8,6', '9,6', '7,7', '7,8', '5,9', '6,9', '5,10', '6,10'
  ]),

  createCustomPreset('char_K_sm', 'K', 'sm', 'letters_upper', [
    '7,6', '9,6', '6,7', '7,7', '6,8', '7,8', '5,9', '7,9', '5,10', '7,10'
  ]),

  createCustomPreset('char_L_sm', 'L', 'sm', 'letters_upper', [
    '7,6', '6,7', '6,8', '5,9', '5,10', '6,10', '7,10'
  ]),

  createCustomPreset('char_M_sm', 'M', 'sm', 'letters_upper', [
    '7,6', '10,6', '6,7', '7,7', '8,7', '9,7', '6,8', '9,8', '5,9', '8,9', '5,10', '8,10'
  ]),

  createCustomPreset('char_N_sm', 'N', 'sm', 'letters_upper', [
    '7,6', '10,6', '6,7', '7,7', '9,7', '6,8', '8,8', '9,8', '5,9', '8,9', '5,10', '8,10'
  ]),

  createCustomPreset('char_O_sm', 'O', 'sm', 'letters_upper', [
    '8,6', '9,6', '6,7', '9,7', '6,8', '9,8', '5,9', '8,9', '6,10', '7,10'
  ]),

  createCustomPreset('char_P_sm', 'P', 'sm', 'letters_upper', [
    '7,6', '8,6', '9,6', '6,7', '8,7', '6,8', '7,8', '8,8', '5,9', '5,10'
  ]),

  createCustomPreset('char_Q_sm', 'Q', 'sm', 'letters_upper', [
    '8,6', '9,6', '6,7', '9,7', '6,8', '9,8', '5,9', '7,9', '8,9', '6,10', '8,10', '8,11'
  ]),

  createCustomPreset('char_R_sm', 'R', 'sm', 'letters_upper', [
    '7,6', '8,6', '9,6', '6,7', '8,7', '6,8', '7,8', '5,9', '7,9', '5,10', '7,10'
  ]),

  createCustomPreset('char_S_sm', 'S', 'sm', 'letters_upper', [
    '8,6', '9,6', '6,7', '7,8', '7,9', '5,10', '6,10'
  ]),

  createCustomPreset('char_T_sm', 'T', 'sm', 'letters_upper', [
    '7,6', '8,6', '9,6', '7,7', '7,8', '6,9', '6,10'
  ]),

  createCustomPreset('char_U_sm', 'U', 'sm', 'letters_upper', [
    '7,6', '9,6', '6,7', '8,7', '6,8', '8,8', '5,9', '7,9', '6,10', '7,10'
  ]),

  createCustomPreset('char_V_sm', 'V', 'sm', 'letters_upper', [
    '7,6', '9,6', '6,7', '8,7', '6,8', '8,8', '6,9', '6,10'
  ]),

  createCustomPreset('char_W_sm', 'W', 'sm', 'letters_upper', [
    '7,6', '10,6', '6,7', '9,7', '6,8', '7,8', '8,8', '9,8', '5,9', '8,9', '6,10', '7,10'
  ]),

  createCustomPreset('char_X_sm', 'X', 'sm', 'letters_upper', [
    '7,6', '9,6', '7,7', '7,8', '5,9', '7,9', '5,10', '7,10'
  ]),

  createCustomPreset('char_Y_sm', 'Y', 'sm', 'letters_upper', [
    '7,6', '9,6', '6,7', '8,7', '7,8', '6,9', '6,10'
  ]),

  createCustomPreset('char_Z_sm', 'Z', 'sm', 'letters_upper', [
    '7,6', '8,6', '9,6', '8,7', '7,8', '5,9', '5,10', '6,10', '7,10'
  ]),

  createCustomPreset('char_a_sm', 'a', 'sm', 'letters_lower', [
    '7,7', '8,7', '9,8', '6,9', '7,9', '8,9', '5,10', '6,10', '8,10'
  ]),

  createCustomPreset('char_b_sm', 'b', 'sm', 'letters_lower', [
    '7,5', '7,6', '6,7', '7,7', '8,7', '6,8', '9,8', '5,9', '8,9', '5,10', '6,10', '7,10'
  ]),

  createCustomPreset('char_c_sm', 'c', 'sm', 'letters_lower', [
    '7,7', '8,7', '6,8', '5,9', '6,10', '7,10'
  ]),

  createCustomPreset('char_d_sm', 'd', 'sm', 'letters_lower', [
    '10,5', '10,6', '7,7', '8,7', '9,7', '6,8', '9,8', '5,9', '8,9', '6,10', '7,10', '8,10'
  ]),

  createCustomPreset('char_e_sm', 'e', 'sm', 'letters_lower', [
    '7,7', '8,7', '6,8', '7,8', '8,8', '9,8', '5,9', '6,10', '7,10'
  ]),

  createCustomPreset('char_f_sm', 'f', 'sm', 'letters_lower', [
    '8,5', '9,5', '7,6', '6,7', '7,7', '8,7', '6,8', '5,9', '5,10'
  ]),

  createCustomPreset('char_g_sm', 'g', 'sm', 'letters_lower', [
    '7,7', '8,7', '9,7', '6,8', '9,8', '5,9', '8,9', '6,10', '7,10', '8,10', '7,11', '4,12', '5,12', '6,12'
  ]),

  createCustomPreset('char_h_sm', 'h', 'sm', 'letters_lower', [
    '7,5', '7,6', '6,7', '7,7', '8,7', '6,8', '9,8', '5,9', '8,9', '5,10', '8,10'
  ]),

  createCustomPreset('char_i_sm', 'i', 'sm', 'letters_lower', [
    '8,5', '7,7', '7,8', '6,9', '5,10', '6,10', '7,10'
  ]),

  createCustomPreset('char_j_sm', 'j', 'sm', 'letters_lower', [
    '9,5', '8,7', '8,8', '7,9', '7,10', '6,11', '3,12', '4,12', '5,12'
  ]),

  createCustomPreset('char_k_sm', 'k', 'sm', 'letters_lower', [
    '7,5', '7,6', '6,7', '9,7', '6,8', '8,8', '5,9', '8,9', '5,10', '8,10'
  ]),

  createCustomPreset('char_l_sm', 'l', 'sm', 'letters_lower', [
    '7,5', '8,5', '8,6', '7,7', '7,8', '6,9', '5,10', '6,10', '7,10'
  ]),

  createCustomPreset('char_m_sm', 'm', 'sm', 'letters_lower', [
    '6,7', '7,7', '9,7', '6,8', '8,8', '10,8', '5,9', '7,9', '9,9', '5,10', '7,10', '9,10'
  ]),

  createCustomPreset('char_n_sm', 'n', 'sm', 'letters_lower', [
    '6,7', '7,7', '8,7', '6,8', '9,8', '5,9', '8,9', '5,10', '8,10'
  ]),

  createCustomPreset('char_o_sm', 'o', 'sm', 'letters_lower', [
    '7,7', '8,7', '6,8', '9,8', '5,9', '8,9', '6,10', '7,10'
  ]),

  createCustomPreset('char_p_sm', 'p', 'sm', 'letters_lower', [
    '6,7', '7,7', '8,7', '6,8', '9,8', '5,9', '8,9', '5,10', '6,10', '7,10', '4,11', '4,12'
  ]),

  createCustomPreset('char_q_sm', 'q', 'sm', 'letters_lower', [
    '7,7', '8,7', '9,7', '6,8', '9,8', '5,9', '8,9', '6,10', '7,10', '8,10', '7,11', '7,12'
  ]),

  createCustomPreset('char_r_sm', 'r', 'sm', 'letters_lower', [
    '6,7', '7,7', '8,7', '6,8', '5,9', '5,10'
  ]),

  createCustomPreset('char_s_sm', 's', 'sm', 'letters_lower', [
    '7,7', '8,7', '6,8', '7,8', '8,8', '8,9', '5,10', '6,10'
  ]),

  createCustomPreset('char_t_sm', 't', 'sm', 'letters_lower', [
    '8,5', '7,6', '8,6', '9,6', '7,7', '7,8', '6,9', '6,10', '7,10'
  ]),

  createCustomPreset('char_u_sm', 'u', 'sm', 'letters_lower', [
    '6,7', '9,7', '6,8', '9,8', '5,9', '8,9', '6,10', '7,10', '8,10'
  ]),

  createCustomPreset('char_v_sm', 'v', 'sm', 'letters_lower', [
    '6,7', '9,7', '6,8', '9,8', '6,9', '7,9', '6,10'
  ]),

  createCustomPreset('char_w_sm', 'w', 'sm', 'letters_lower', [
    '6,7', '8,7', '10,7', '6,8', '8,8', '10,8', '6,9', '7,9', '8,9', '5,10', '9,10'
  ]),

  createCustomPreset('char_x_sm', 'x', 'sm', 'letters_lower', [
    '6,7', '9,7', '7,8', '8,8', '6,9', '7,9', '5,10', '8,10'
  ]),

  createCustomPreset('char_y_sm', 'y', 'sm', 'letters_lower', [
    '6,7', '9,7', '6,8', '9,8', '6,9', '7,9', '6,10', '8,10', '7,11', '4,12', '5,12', '6,12'
  ]),

  createCustomPreset('char_z_sm', 'z', 'sm', 'letters_lower', [
    '6,7', '7,7', '8,7', '9,7', '8,8', '6,9', '5,10', '6,10', '7,10', '8,10'
  ]),

  createCustomPreset('char_a_med', 'a', 'med', 'letters_lower', [
    '6,6', '7,6', '8,6', '9,6', '4,7', '8,7', '4,8', '5,8', '6,8', '7,8', '8,8', '3,9', '7,9', '3,10', '4,10', '7,10'
  ]),

  createCustomPreset('char_b_med', 'b', 'med', 'letters_lower', [
    '6,4', '5,5', '5,6', '6,6', '7,6', '8,6', '4,7', '8,7', '4,8', '8,8', '3,9', '7,9', '3,10', '4,10', '5,10', '6,10'
  ]),

  createCustomPreset('char_c_med', 'c', 'med', 'letters_lower', [
    '6,6', '7,6', '8,6', '9,6', '4,7', '4,8', '3,9', '4,10', '5,10', '6,10', '7,10'
  ]),

  createCustomPreset('char_d_med', 'd', 'med', 'letters_lower', [
    '10,4', '9,5', '6,6', '7,6', '8,6', '9,6', '4,7', '8,7', '4,8', '8,8', '3,9', '7,9', '4,10', '5,10', '6,10', '7,10'
  ]),

  createCustomPreset('char_e_med', 'e', 'med', 'letters_lower', [
    '6,6', '7,6', '8,6', '9,6', '4,7', '8,7', '4,8', '5,8', '6,8', '7,8', '8,8', '3,9', '4,10', '5,10', '6,10', '7,10'
  ]),

  createCustomPreset('char_f_med', 'f', 'med', 'letters_lower', [
    '8,4', '9,4', '6,5', '5,6', '6,6', '7,6', '8,6', '5,7', '5,8', '4,9', '4,10'
  ]),

  createCustomPreset('char_g_med', 'g', 'med', 'letters_lower', [
    '6,6', '7,6', '8,6', '9,6', '4,7', '8,7', '4,8', '8,8', '3,9', '7,9', '4,10', '5,10', '6,10', '7,10', '6,11', '3,12', '4,12', '5,12'
  ]),

  createCustomPreset('char_h_med', 'h', 'med', 'letters_lower', [
    '6,4', '5,5', '5,6', '6,6', '7,6', '8,6', '4,7', '8,7', '4,8', '8,8', '3,9', '7,9', '3,10', '7,10'
  ]),

  createCustomPreset('char_i_med', 'i', 'med', 'letters_lower', [
    '8,4', '7,6', '6,7', '6,8', '5,9', '4,10', '5,10', '6,10'
  ]),

  createCustomPreset('char_j_med', 'j', 'med', 'letters_lower', [
    '9,4', '8,6', '7,7', '7,8', '6,9', '6,10', '5,11', '2,12', '3,12', '4,12'
  ]),

  createCustomPreset('char_k_med', 'k', 'med', 'letters_lower', [
    '6,4', '5,5', '5,6', '9,6', '4,7', '7,7', '4,8', '6,8', '7,8', '3,9', '7,9', '3,10', '7,10'
  ]),

  createCustomPreset('char_l_med', 'l', 'med', 'letters_lower', [
    '7,4', '8,4', '7,5', '7,6', '6,7', '6,8', '5,9', '4,10', '5,10', '6,10'
  ]),

  createCustomPreset('char_m_med', 'm', 'med', 'letters_lower', [
    '5,6', '6,6', '8,6', '4,7', '6,7', '8,7', '4,8', '6,8', '8,8', '3,9', '5,9', '7,9', '3,10', '5,10', '7,10'
  ]),

  createCustomPreset('char_n_med', 'n', 'med', 'letters_lower', [
    '5,6', '6,6', '7,6', '8,6', '4,7', '8,7', '4,8', '8,8', '3,9', '7,9', '3,10', '7,10'
  ]),

  createCustomPreset('char_o_med', 'o', 'med', 'letters_lower', [
    '6,6', '7,6', '8,6', '4,7', '8,7', '4,8', '8,8', '3,9', '7,9', '4,10', '5,10', '6,10'
  ]),

  createCustomPreset('char_p_med', 'p', 'med', 'letters_lower', [
    '5,6', '6,6', '7,6', '8,6', '4,7', '8,7', '4,8', '8,8', '3,9', '7,9', '3,10', '4,10', '5,10', '6,10', '2,11', '2,12'
  ]),

  createCustomPreset('char_q_med', 'q', 'med', 'letters_lower', [
    '6,6', '7,6', '8,6', '9,6', '4,7', '8,7', '4,8', '8,8', '3,9', '7,9', '4,10', '5,10', '6,10', '7,10', '6,11', '6,12'
  ]),

  createCustomPreset('char_r_med', 'r', 'med', 'letters_lower', [
    '5,6', '6,6', '7,6', '8,6', '4,7', '4,8', '3,9', '3,10'
  ]),

  createCustomPreset('char_s_med', 's', 'med', 'letters_lower', [
    '6,6', '7,6', '8,6', '9,6', '4,7', '5,8', '6,8', '7,8', '7,9', '3,10', '4,10', '5,10', '6,10'
  ]),

  createCustomPreset('char_t_med', 't', 'med', 'letters_lower', [
    '8,4', '6,5', '7,5', '8,5', '7,6', '6,7', '6,8', '5,9', '5,10', '6,10'
  ]),

  createCustomPreset('char_u_med', 'u', 'med', 'letters_lower', [
    '5,6', '9,6', '4,7', '8,7', '4,8', '8,8', '3,9', '7,9', '4,10', '5,10', '6,10', '7,10'
  ]),

  createCustomPreset('char_v_med', 'v', 'med', 'letters_lower', [
    '5,6', '9,6', '4,7', '8,7', '5,8', '7,8', '4,9', '6,9', '5,10'
  ]),

  createCustomPreset('char_w_med', 'w', 'med', 'letters_lower', [
    '5,6', '7,6', '9,6', '4,7', '6,7', '8,7', '5,8', '6,8', '7,8', '3,9', '7,9', '3,10', '7,10'
  ]),

  createCustomPreset('char_x_med', 'x', 'med', 'letters_lower', [
    '5,6', '9,6', '5,7', '7,7', '6,8', '4,9', '6,9', '3,10', '7,10'
  ]),

  createCustomPreset('char_y_med', 'y', 'med', 'letters_lower', [
    '5,6', '9,6', '4,7', '8,7', '5,8', '7,8', '5,9', '7,9', '7,10', '6,11', '3,12', '4,12', '5,12'
  ]),

  createCustomPreset('char_z_med', 'z', 'med', 'letters_lower', [
    '5,6', '6,6', '7,6', '8,6', '9,6', '7,7', '6,8', '4,9', '3,10', '4,10', '5,10', '6,10', '7,10'
  ]),

  createCustomPreset('greek_alpha_sm', 'α', 'sm', 'greek', [
    '7,7', '8,7', '6,8', '9,8', '6,9', '7,9', '5,10', '8,10'
  ]),

  createCustomPreset('greek_beta_med', 'β', 'med', 'greek', [
    '6,4', '5,5', '6,5', '7,5', '8,5', '5,6', '9,6', '4,7', '5,7', '6,7', '7,7', '4,8', '8,8', '3,9', '7,9', '3,10', '4,10', '5,10', '6,10', '2,11', '2,12'
  ]),

  createCustomPreset('greek_gamma_med', 'γ', 'med', 'greek', [
    '6,4', '7,4', '8,4', '9,4', '10,4', '6,5', '8,5', '6,6', '8,6', '6,7', '6,8', '5,9', '5,10', '3,11', '2,12'
  ]),

  createCustomPreset('greek_delta_med', 'δ', 'med', 'greek', [
    '8,4', '6,5', '5,6', '6,6', '7,6', '8,6', '4,7', '8,7', '4,8', '8,8', '3,9', '7,9', '4,10', '5,10', '6,10'
  ]),

  createCustomPreset('greek_epsilon_sm', 'ε', 'sm', 'greek', [
    '7,7', '8,7', '6,8', '7,8', '5,9', '6,10', '7,10'
  ]),

  createCustomPreset('greek_theta_med', 'θ', 'med', 'greek', [
    '7,4', '8,4', '9,4', '5,5', '9,5', '5,6', '9,6', '4,7', '5,7', '6,7', '7,7', '8,7', '4,8', '8,8', '3,9', '7,9', '4,10', '5,10', '6,10'
  ]),

  createCustomPreset('greek_lambda_med', 'λ', 'med', 'greek', [
    '8,4', '7,5', '6,6', '8,6', '5,7', '7,7', '4,8', '7,8', '3,9', '7,9', '3,10', '7,10'
  ]),

  createCustomPreset('greek_mu_med', 'μ', 'med', 'greek', [
    '5,6', '9,6', '4,7', '8,7', '4,8', '8,8', '3,9', '7,9', '3,10', '4,10', '5,10', '6,10', '2,11', '2,12'
  ]),

  createCustomPreset('greek_pi_med', 'π', 'med', 'greek', [
    '6,4', '7,4', '8,4', '9,4', '10,4', '6,5', '8,5', '6,6', '8,6', '5,7', '7,7', '5,8', '7,8', '4,9', '6,9', '3,10', '4,10', '6,10', '7,10'
  ]),

  createCustomPreset('greek_rho_med', 'ρ', 'med', 'greek', [
    '6,6', '7,6', '8,6', '4,7', '8,7', '4,8', '8,8', '3,9', '4,9', '5,9', '6,9', '3,10', '2,11', '2,12'
  ]),

  createCustomPreset('greek_sigma_med', 'σ', 'med', 'greek', [
    '5,6', '6,6', '7,6', '8,6', '9,6', '4,7', '4,8', '3,9', '7,9', '4,10', '5,10', '6,10'
  ]),

  createCustomPreset('greek_phi_med', 'φ', 'med', 'greek', [
    '8,4', '7,5', '6,6', '7,6', '8,6', '4,7', '6,7', '8,7', '4,8', '6,8', '8,8', '4,9', '5,9', '6,9', '5,10', '4,11', '4,12'
  ]),

  createCustomPreset('greek_psi_med', 'ψ', 'med', 'greek', [
    '6,4', '8,4', '10,4', '5,5', '7,5', '9,5', '5,6', '7,6', '9,6', '4,7', '5,7', '6,7', '7,7', '8,7', '6,8', '5,9', '5,10', '4,11', '4,12'
  ]),

  createCustomPreset('greek_omega_med', 'ω', 'med', 'greek', [
    '5,6', '9,6', '4,7', '8,7', '4,8', '6,8', '8,8', '3,9', '5,9', '7,9', '4,10', '6,10'
  ]),

  createCustomPreset('sym_plus_med', '+', 'med', 'operators', [
    '7,5', '7,6', '4,7', '5,7', '6,7', '7,7', '8,7', '6,8', '5,9'
  ]),

  createCustomPreset('sym_minus_med', '-', 'med', 'operators', [
    '4,7', '5,7', '6,7', '7,7', '8,7'
  ]),

  createCustomPreset('sym_equals_med', '=', 'med', 'operators', [
    '5,6', '6,6', '7,6', '8,6', '9,6', '4,8', '5,8', '6,8', '7,8', '8,8'
  ]),

  createCustomPreset('sym_paren_open_med', '(', 'med', 'operators', [
    '9,4', '10,4', '7,5', '6,6', '5,7', '5,8', '5,9', '6,10', '7,10'
  ]),

  createCustomPreset('sym_paren_close_med', ')', 'med', 'operators', [
    '6,4', '7,4', '7,5', '8,6', '7,7', '7,8', '5,9', '3,10', '4,10'
  ]),

  createCustomPreset('sym_bracket_open_med', '[', 'med', 'operators', [
    '7,4', '8,4', '9,4', '6,5', '6,6', '5,7', '5,8', '4,9', '4,10', '5,10', '6,10'
  ]),

  createCustomPreset('sym_bracket_close_med', ']', 'med', 'operators', [
    '7,4', '8,4', '9,4', '8,5', '8,6', '7,7', '7,8', '6,9', '4,10', '5,10', '6,10'
  ]),

  createCustomPreset('sym_sqrt_med', '√', 'med', 'operators', [
    '10,4', '8,5', '7,6', '4,7', '5,7'
  ]),

  createCustomPreset('sym_integral_med', '∫', 'med', 'operators', [
    '8,4', '9,4', '10,4', '7,5', '7,6', '6,7', '6,8', '5,9', '3,10', '4,10', '5,10'
  ]),

  createCustomPreset('sym_dot_med', '·', 'med', 'operators', [
    '6,7'
  ]),

  createCustomPreset('sym_slash_med', '/', 'med', 'operators', [
    '10,4', '8,5', '8,6', '6,7', '6,8', '4,9', '3,10'
  ])
];
