use super::{
    crypto::{decrypt_aes_gcm, derive_key, encrypt_aes_gcm, generate_unambiguous_recovery_key},
    DbState, DbStatus, VaultConfig,
};
use base64::{engine::general_purpose, Engine as _};

impl DbState {
    pub fn get_status(&self) -> Result<DbStatus, String> {
        let vault = self.load_vault()?;
        let is_initialized = vault.as_ref().map(|v| v.is_initialized).unwrap_or(false);
        let is_unlocked = self.conn.is_some();
        let needs_migration = !is_initialized && self.legacy_db_path().exists();
        Ok(DbStatus {
            is_initialized,
            is_unlocked,
            needs_migration,
        })
    }

    pub fn setup_master_password(&mut self, password: &str) -> Result<String, String> {
        if password.trim().len() < 6 {
            return Err("La contraseña debe tener al menos 6 caracteres".to_string());
        }

        if self.enc_db_path().exists() || self.get_status()?.is_initialized {
            return Err(
                "Ya hay una bóveda configurada. Inicia sesión o recupera el acceso.".to_string(),
            );
        }

        let mdk = rand::random::<[u8; 32]>();
        let recovery_key = self.save_new_credentials(password, &mdk)?;
        self.open_db(mdk)?;

        Ok(recovery_key)
    }

    // Alta, recuperación y cambio de contraseña renuevan ambas sales y la clave de recuperación.
    fn save_new_credentials(&self, password: &str, mdk: &[u8; 32]) -> Result<String, String> {
        let salt_p = rand::random::<[u8; 32]>();
        let salt_r = rand::random::<[u8; 32]>();
        let key_p = derive_key(password, &salt_p)?;
        let recovery_key = generate_unambiguous_recovery_key();
        let key_r = derive_key(&recovery_key, &salt_r)?;

        let encrypted_mdk_password = encrypt_aes_gcm(&key_p, mdk)?;
        let encrypted_mdk_recovery = encrypt_aes_gcm(&key_r, mdk)?;

        let config = VaultConfig {
            is_initialized: true,
            salt_password: general_purpose::STANDARD.encode(salt_p),
            salt_recovery: general_purpose::STANDARD.encode(salt_r),
            encrypted_mdk_password,
            encrypted_mdk_recovery,
        };

        self.save_vault(&config)?;
        Ok(recovery_key)
    }

    pub fn login(&mut self, password: &str) -> Result<(), String> {
        let vault = self
            .load_vault()?
            .ok_or_else(|| "La bóveda no está configurada".to_string())?;
        let salt_p = general_purpose::STANDARD
            .decode(&vault.salt_password)
            .map_err(|e| e.to_string())?;
        let key_p = derive_key(password, &salt_p)?;

        let mdk: [u8; 32] = decrypt_aes_gcm(&key_p, &vault.encrypted_mdk_password)?
            .try_into()
            .map_err(|_| "Error de integridad de clave".to_string())?;

        self.open_db(mdk)?;
        Ok(())
    }

    pub fn logout(&mut self) -> Result<(), String> {
        // Conservar la sesión si falla el guardado para permitir reintentarlo sin perder datos.
        self.persist_db()?;
        self.lock_session();
        Ok(())
    }

    pub fn recover_access(
        &mut self,
        recovery_key: &str,
        new_password: &str,
    ) -> Result<String, String> {
        if new_password.trim().len() < 6 {
            return Err("La nueva contraseña debe tener al menos 6 caracteres".to_string());
        }

        let vault = self
            .load_vault()?
            .ok_or_else(|| "La bóveda no está configurada".to_string())?;
        let clean_recovery_key = recovery_key.trim().to_uppercase().replace(" ", "");
        let salt_r = general_purpose::STANDARD
            .decode(&vault.salt_recovery)
            .map_err(|e| e.to_string())?;
        let key_r = derive_key(&clean_recovery_key, &salt_r)?;

        let mdk: [u8; 32] = decrypt_aes_gcm(&key_r, &vault.encrypted_mdk_recovery)?
            .try_into()
            .map_err(|_| "Clave de recuperación incorrecta".to_string())?;

        let new_recovery_key = self.save_new_credentials(new_password, &mdk)?;
        self.open_db(mdk)?;

        Ok(new_recovery_key)
    }

    pub fn change_password(
        &mut self,
        current_password: &str,
        new_password: &str,
    ) -> Result<String, String> {
        if new_password.trim().len() < 6 {
            return Err("La nueva contraseña debe tener al menos 6 caracteres".to_string());
        }
        let mdk = match self.mdk {
            Some(m) => m,
            None => return Err("La aplicación está bloqueada".to_string()),
        };

        let vault = self
            .load_vault()?
            .ok_or_else(|| "La bóveda no está configurada".to_string())?;
        let salt_p = general_purpose::STANDARD
            .decode(&vault.salt_password)
            .map_err(|e| e.to_string())?;
        let key_p = derive_key(current_password, &salt_p)?;

        // Verificar contraseña actual
        let _ = decrypt_aes_gcm(&key_p, &vault.encrypted_mdk_password)?;

        self.save_new_credentials(new_password, &mdk)
    }
}
